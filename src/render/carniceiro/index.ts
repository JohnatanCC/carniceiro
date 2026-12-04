import * as THREE from 'three';
import { CEIL, type GameMap } from '../../sim/map';
import type { GameEvent } from '../../sim/game';
import type { MState } from '../../sim/monster';
import type { Textures } from '../textures';
import { poseFor, blendPose, transitionTime, type MonsterLike, type Pose } from './choreo';
import { FaceCtl } from './faceCtl';
import { makeFaceGeometry, makeFaceMaterial } from './faceGeo';
import { Body } from './body';
import { Smoke } from './smoke';
import { Arms } from './arm';
import { springTo, wrapAngle, type Spring } from '../anim';

export { ARMS } from './arm';
export { SMOKE_COUNT } from './smoke';
export type { MonsterLike } from './choreo';
export const FACES = 6;

/** Where each face first surfaces [u around the body from the front, v height] and its size. */
const FACE_SLOTS: [number, number, number][] = [[0, 0.92, 1.3], [0.9, 0.78, 1.0], [0.12, 0.66, 0.95], [0.95, 0.5, 1.15], [0.06, 0.4, 0.9], [0.5, 0.85, 1.05]];
const OOZE = 0.3;
/** metres dragged per crawl cycle; at a standstill the arms still paw slowly */
const CRAWL_LEN = 2.2, CRAWL_IDLE = 0.15;

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _cam = new THREE.Vector3(), _fwd = new THREE.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k: number) => k * k * (3 - 2 * k);

/** The Carniceiro: a deforming dark mass with faces surfacing in it and long-fingered arms. */
export class MonsterView {
  readonly group = new THREE.Group();
  /** flips upside down on the ceiling */
  readonly inner = new THREE.Group();
  readonly body: Body; readonly arms: Arms; readonly smoke: Smoke;
  readonly faces: THREE.Mesh[] = []; readonly faceCtls: FaceCtl[] = [];
  private faceSlot: { u: number; v: number }[] = [];
  private faceGeos: THREE.BufferGeometry[]; private faceMat: THREE.MeshStandardMaterial;
  private pose: Pose; private from: Pose; private blendK = 1; private blendDur = 0;
  private lastState: MState | null = null; private lastChasing = false;
  private time = 0; private drop = 1; private ooze = 0; private oozeDir = new THREE.Vector3();
  private deathT = 0; private struggle = 0;
  /** smoothed facing, ground speed and forward surge; crawl cycle position; last position (NaN = none) */
  private yaw: Spring = { x: 0, v: 0 }; private speed: Spring = { x: 0, v: 0 }; private surge: Spring = { x: 0, v: 0 };
  private cycle = 0; private lx = NaN; private lz = NaN; private lastSpeed = 0;

  constructor(tex: Textures, private map: Pick<GameMap, 'lockers'>, private rnd: () => number = Math.random) {
    this.body = new Body(); this.smoke = new Smoke(tex.smoke); this.arms = new Arms(this.body, undefined, rnd);
    this.inner.add(this.body.mesh, this.arms.mesh, this.smoke.mesh);
    this.faceGeos = [1, 2, 3].map((s) => makeFaceGeometry(s)); this.faceMat = makeFaceMaterial();
    for (let i = 0; i < FACES; i++) {
      const f = new THREE.Mesh(this.faceGeos[i % 3], this.faceMat), [u, v, s] = FACE_SLOTS[i % FACE_SLOTS.length];
      f.scale.setScalar(s); f.updateMorphTargets(); f.frustumCulled = false;
      this.inner.add(f); this.faces.push(f); this.faceSlot.push({ u, v });
      const ctl = new FaceCtl(rnd);
      if (i < 3) ctl.force('live'); // a few faces are out from the start
      this.faceCtls.push(ctl);
    }
    this.group.add(this.inner);
    this.pose = poseFor('patrol', false); this.from = this.pose;
  }

  onEvent(e: GameEvent) {
    const scream = (n: number) => {
      const order = this.faceCtls.map((c, i) => ({ i, k: (c.phase === 'live' ? 0 : 1) + this.rnd() })).sort((a, b) => a.k - b.k);
      for (const { i } of order.slice(0, n)) this.faceCtls[i].scream();
    };
    switch (e.type) {
      case 'chaseStart': scream(this.rnd() < 0.5 ? 1 : 2); break;
      case 'ceilingDrop': scream(2); break;
      case 'lockerBurst': {
        const l = e.id !== undefined ? this.map.lockers[e.id] : undefined;
        this.ooze = OOZE; this.oozeDir.set(-(l?.dx ?? 0), 0, -(l?.dz ?? 0));
        scream(FACES); break;
      }
      case 'lockStruggle': this.struggle = 3; break;
      case 'death': scream(FACES); break;
    }
  }

  /** `dying`: death close-up in front of `cam`, whatever the AI state. */
  update(dt: number, m: MonsterLike, cam: THREE.Camera, dying = false) {
    this.time += dt; this.struggle = Math.max(0, this.struggle - dt);
    const g = this.group, inner = this.inner;
    if (m.state !== this.lastState || m.chasing !== this.lastChasing) {
      this.from = this.pose; this.blendK = 0; this.blendDur = transitionTime(m.state);
      this.lastState = m.state; this.lastChasing = m.chasing;
    }
    this.blendK = this.blendDur > 0 ? Math.min(1, this.blendK + dt / this.blendDur) : 1;
    const target = poseFor(m.state, m.chasing);
    let pose = blendPose(this.from, target, ease(this.blendK)); // eased: no kink at the start or end of a change
    if (dying) { this.deathT += dt; pose = { ...poseFor('windup', true), arms: 'closeup' }; }
    this.pose = pose;
    pose = { ...pose, body: { ...pose.body } }; // what is drawn: lean, surge and ooze go on this copy, never into the blend

    const inLocker = !dying && m.state === 'exitLocker';
    g.visible = dying || target.visible || inLocker; // hiding is never blended
    if (!g.visible) { this.ooze = 0; this.lx = NaN; return; }

    // placement
    if (dying) {
      cam.getWorldPosition(_cam); cam.getWorldDirection(_fwd); _fwd.y = 0;
      if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, -1);
      _fwd.normalize();
      const d = Math.max(0.9, 2.2 - this.deathT * 5);
      g.position.set(_cam.x + _fwd.x * d, _cam.y - 2.0, _cam.z + _fwd.z * d);
      g.rotation.set(0, Math.atan2(_cam.x - g.position.x, _cam.z - g.position.z), 0);
      this.drop = 1; inner.scale.set(1, 1, 1); inner.position.set(0, 0, 0); inner.rotation.set(0, 0, 0); this.lx = NaN;
    } else {
      this.drop = m.state === 'ceiling' ? 0 : Math.min(1, this.drop + dt / (m.state === 'dropping' ? 0.6 : 0.01));
      const hang = 1 - this.drop;
      g.position.set(m.x, m.y + hang * (CEIL - 0.05), m.z);
      if (inLocker) { const l = this.map.lockers[m.lockerId]; g.position.set(l.cx + 0.5, m.y, l.cz + 0.5); g.rotation.set(0, Math.atan2(l.dx, l.dz), 0); this.lx = NaN; }
      inner.scale.set(1, 1 - 2 * hang, 1);
      inner.position.set(0, 0, 0); inner.rotation.set(0, 0, 0);
      if (!inLocker) this.locomotion(dt, m, pose);
      if (this.ooze > 0) {
        this.ooze = Math.max(0, this.ooze - dt);
        const k = ease(1 - this.ooze / OOZE);
        pose.body.stretchY = 1.6 + (pose.body.stretchY - 1.6) * k;
        pose.body.squash = 0.6 + (pose.body.squash - 0.6) * k;
        g.position.addScaledVector(this.oozeDir, 0.5 * (1 - k));
      }
    }
    g.updateMatrixWorld(true);

    this.body.apply(pose.body, this.time);
    this.body.mesh.visible = !inLocker;
    if (inLocker) {
      this.arms.setFingersOnly(true, _v.set(0, 1.0, 0.45), _n.set(0, 0, 1));
      this.smoke.update(dt, cam, this.struggle > 0 ? 0.45 : 0.3, 1.5, _v.set(0, 0.5, 0.5), 0.35);
    } else {
      this.arms.setFingersOnly(false);
      this.smoke.update(dt, cam, 1, m.chasing || dying ? 2.2 : 1);
    }
    this.arms.update(dt, pose.arms, m.chasing ? 2 : 1, dying ? this.deathT : this.time, this.cycle);
    this.updateFaces(dt, pose, cam, inLocker, dying);
  }

  /**
   * Turning, leaning and dragging: the mass turns with some weight, leans into its speed and into turns,
   * and surges forward each time the arms pull (the crawl cycle advances with the distance covered).
   */
  private locomotion(dt: number, m: MonsterLike, pose: Pose) {
    const g = this.group, fresh = Number.isNaN(this.lx);
    const moved = fresh ? 0 : Math.hypot(m.x - this.lx, m.z - this.lz);
    this.lx = m.x; this.lz = m.z;
    if (fresh) { this.yaw.x = g.rotation.y; this.yaw.v = 0; } // e.g. leaving the locker: turn from where it faced
    springTo(this.yaw, this.yaw.x + wrapAngle(m.yaw - this.yaw.x), dt, m.state === 'windup' || m.state === 'dropping' ? 160 : 45, 0.85);
    g.rotation.set(0, this.yaw.x, 0);
    const sp = dt > 0 ? Math.min(8, moved / dt) : 0;
    springTo(this.speed, sp, dt, 30, 1);
    this.cycle += moved / CRAWL_LEN + dt * CRAWL_IDLE;
    // drag: the body stretches forward as the arms pull (40–100% of the cycle), then gathers
    const c = this.cycle - Math.floor(this.cycle), pull = Math.sin(Math.PI * Math.max(0, (c - 0.4) / 0.6));
    springTo(this.surge, Math.min(1, this.speed.x / 4) * pull, dt, 60, 0.6);
    const accel = dt > 0 ? (this.speed.x - this.lastSpeed) / dt : 0; this.lastSpeed = this.speed.x;
    pose.body.lean += Math.min(0.35, this.speed.x * 0.05) + Math.max(-0.2, Math.min(0.2, accel * 0.02)) + this.surge.x * 0.12;
    pose.body.stretchY *= 1 - this.surge.x * 0.05; pose.body.squash *= 1 + this.surge.x * 0.04;
    this.inner.rotation.z = Math.max(-0.2, Math.min(0.2, -this.yaw.v * this.speed.x * 0.03)); // banks into turns
    this.inner.position.z = this.surge.x * 0.06;
  }

  private updateFaces(dt: number, pose: Pose, cam: THREE.Camera, hidden: boolean, dying: boolean) {
    cam.getWorldPosition(_cam); this.inner.worldToLocal(_cam);
    this.faces.forEach((f, i) => {
      const ctl = this.faceCtls[i], slot = this.faceSlot[i], before = ctl.phase;
      if (dying && i === 0 && ctl.phase !== 'live') ctl.force('live');
      this.body.surface(dying && i === 0 ? 0 : slot.u, dying && i === 0 ? 0.95 : slot.v, f.position);
      _n.set(f.position.x, 0.25, f.position.z).normalize();
      const yaw0 = Math.atan2(_n.x, _n.z);
      _v.subVectors(_cam, f.position);
      ctl.update(dt, pose.face, { yaw: wrap(Math.atan2(_v.x, _v.z) - yaw0), pitch: Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) });
      if (before === 'hidden' && ctl.phase === 'emerge') { // resurface somewhere else
        const [u, v] = FACE_SLOTS[i % FACE_SLOTS.length];
        slot.u = u + (this.rnd() - 0.5) * 0.12; slot.v = Math.min(0.95, Math.max(0.3, v + (this.rnd() - 0.5) * 0.2));
      }
      f.visible = !hidden && ctl.depth > 0.01;
      f.position.addScaledVector(_n, ctl.depth * 0.1 - 0.12);
      if (dying && i === 0) f.position.addScaledVector(_n, Math.min(0.15, this.deathT * 0.3));
      const snap = ctl.snap.angle;
      f.rotation.set(-ctl.pitch + snap * 0.25, yaw0 + ctl.yaw + snap * 0.35, snap, 'YXZ');
      const inf = f.morphTargetInfluences!;
      inf[0] = ctl.morph.jawOpen; inf[1] = ctl.morph.scream; inf[2] = ctl.morph.eyesWide; inf[3] = ctl.morph.sneer; inf[4] = ctl.morph.stretch;
      if (dying && i === 0) inf[0] = Math.min(1.4, 1 + this.deathT * 0.4); // the jaw drops past its limit
    });
  }

  /** Meshes the renderer will draw for the monster (an InstancedMesh counts once). */
  drawCalls(): number {
    let n = 0;
    this.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }
  dispose() {
    this.body.dispose(); this.arms.dispose(); this.smoke.dispose();
    this.faceGeos.forEach((g) => g.dispose()); this.faceMat.dispose();
  }
}
