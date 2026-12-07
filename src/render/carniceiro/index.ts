import * as THREE from 'three';
import raw from '../../assets/modelos/carniceiro.bbmodel?raw';
import { CEIL, type GameMap } from '../../sim/map';
import type { GameEvent } from '../../sim/game';
import type { MState } from '../../sim/monster';
import type { Textures } from '../textures';
import { parseBB, buildBB, bbTexture, type BBMesh, type BBModel } from '../bbmodel';
import { springTo, wrapAngle, type Spring } from '../anim';
import { poseFor, blendPose, transitionTime, type MonsterLike, type Pose } from './choreo';
import { CORPOS, ossosFaltando } from './ossos';
import { Rig } from './rig';
import { Rastro, RASTRO_LEN } from './rastro';
import { Cauda } from './cauda';
import { Smoke } from './smoke';

export { SMOKE_COUNT } from './smoke';
export type { MonsterLike } from './choreo';
export const FACES = 3;

const OOZE = 0.3;
/** metres dragged per crawl cycle; at a standstill the hands still paw slowly */
const CRAWL_LEN = 2.2, CRAWL_IDLE = 0.15;
/** where the bodies sit above the floor in the rest pose (the top of the goo column), in metres */
const SEAT = 1.19;

/** the model is read once; its two textures (colour, glow) are shared by every view */
let MODEL: BBModel | null = null, TEX: { map: THREE.Texture; glow: THREE.Texture } | null = null;
function model(): BBModel {
  if (!MODEL) {
    MODEL = parseBB(JSON.parse(raw));
    const missing = ossosFaltando(MODEL.bones.map((b) => b.name));
    if (missing.length) console.error(`modelo: faltam os ossos ${missing.join(', ')} em carniceiro.bbmodel (foram renomeados ou apagados no Blockbench?)`);
  }
  return MODEL;
}
function textures(m: BBModel) {
  if (!TEX) {
    const load = (i: number) => (typeof document === 'undefined' || !m.textures[i]?.source ? new THREE.Texture() : bbTexture(m.textures[i].source));
    TEX = { map: load(0), glow: load(1) };
  }
  return TEX;
}

const _cam = new THREE.Vector3(), _fwd = new THREE.Vector3(), _c = new THREE.Vector3();
const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * The Carniceiro: three teachers' bodies (a Blockbench model moved by its bones) on a column of black goo that
 * trails behind like a snake. `group` is what a scene adds and stays put; the bodies move inside it, in the
 * coordinates of the MonsterLike they are given.
 */
export class MonsterView {
  readonly group = new THREE.Group();
  /** placed where he is, turned to where he faces; flips upside down on the ceiling */
  readonly inner = new THREE.Group();
  readonly rig: Rig; readonly cauda = new Cauda(); readonly smoke: Smoke;
  private bb: BBMesh; private material: THREE.MeshStandardMaterial; private tail = new THREE.Group(); private rastro = new Rastro();
  private pose: Pose; private from: Pose; private blendK = 1; private blendDur = 0;
  private lastState: MState | null = null; private lastChasing = false;
  private time = 0; private drop = 1; private ooze = 0; private oozeDir = new THREE.Vector3();
  private deathT = 0; private struggle = 0; private squeeze: Spring = { x: 1, v: 0 };
  /** smoothed facing, ground speed and forward surge; crawl cycle position; last position (NaN = none) */
  private yaw: Spring = { x: 0, v: 0 }; private speed: Spring = { x: 0, v: 0 }; private surge: Spring = { x: 0, v: 0 };
  private cycle = 0; private lx = NaN; private lz = NaN; private lastSpeed = 0; private accel = 0;

  constructor(tex: Textures, private map: Pick<GameMap, 'lockers'>, private rnd: () => number = Math.random) {
    const m = model(), t = textures(m);
    this.material = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.glow, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: 0.9, metalness: 0 });
    this.bb = buildBB(m, this.material);
    this.rig = new Rig(this.bb, rnd); this.smoke = new Smoke(tex.smoke);
    const front = new THREE.Group(); front.rotation.y = Math.PI; front.add(this.bb.mesh);   // Blockbench's front is −z, the game's is +z
    this.inner.add(front, this.smoke.mesh);
    this.tail.add(this.cauda.mesh, this.cauda.pool);
    this.group.add(this.inner, this.tail);
    this.pose = poseFor('patrol', false); this.from = this.pose;
  }

  onEvent(e: GameEvent) {
    switch (e.type) {
      case 'chaseStart': { const k = Math.floor(this.rnd() * 3) % 3; this.rig.scream(CORPOS[k]); if (this.rnd() < 0.5) this.rig.scream(CORPOS[(k + 1) % 3]); break; }
      case 'ceilingDrop': this.rig.scream('topo'); this.rig.scream(this.rnd() < 0.5 ? 'esq' : 'dir'); break;
      case 'lockerBurst': {
        const l = e.id !== undefined ? this.map.lockers[e.id] : undefined;
        this.ooze = OOZE; this.oozeDir.set(-(l?.dx ?? 0), 0, -(l?.dz ?? 0));
        this.rig.scream('todos'); break;
      }
      case 'lockStruggle': this.struggle = 3; break;
      case 'death': this.rig.scream('todos', 1.5); break;
    }
  }

  /** `dying`: the death close-up in front of `cam`, whatever the AI state. */
  update(dt: number, m: MonsterLike, cam: THREE.Camera, dying = false) {
    this.time += dt; this.struggle = Math.max(0, this.struggle - dt);
    const g = this.group, inner = this.inner;
    if (m.state !== this.lastState || m.chasing !== this.lastChasing) {
      this.from = this.pose; this.blendK = 0; this.blendDur = transitionTime(m.state);
      if (m.state === 'exitLocker') this.squeeze = { x: 0.5, v: 0 };          // he comes out squeezed, at once
      this.lastState = m.state; this.lastChasing = m.chasing;
    }
    this.blendK = this.blendDur > 0 ? Math.min(1, this.blendK + dt / this.blendDur) : 1;
    const target = poseFor(m.state, m.chasing);
    let pose = blendPose(this.from, target, ease(this.blendK)); // eased: no kink at the start or end of a change
    if (dying) { this.deathT += dt; pose = { ...poseFor('chase', true), lean: 0.45, reach: 0.7, spread: 0.3, jaw: 1, snaps: 3, coil: 1, wave: 0, maos: 'agarrar' }; }
    this.pose = pose;
    pose = { ...pose }; // what is drawn: lean and surge go on this copy, never into the blend

    const inLocker = !dying && m.state === 'exitLocker';
    g.visible = dying || target.visible; // hiding is never blended
    if (!g.visible) { this.ooze = 0; this.lx = NaN; this.rastro.reset(); return; }

    // placement
    let hang = 0, floorY = m.y;
    if (dying) {
      cam.getWorldPosition(_cam); g.worldToLocal(_cam); cam.getWorldDirection(_fwd); _fwd.y = 0;
      if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, -1);
      _fwd.normalize();
      const d = Math.max(0.9, 2.2 - this.deathT * 5);
      floorY = _cam.y - 2.0;
      inner.position.set(_cam.x + _fwd.x * d, floorY, _cam.z + _fwd.z * d);
      inner.rotation.set(0, Math.atan2(_cam.x - inner.position.x, _cam.z - inner.position.z), 0);
      this.drop = 1; inner.scale.set(1, 1, 1); this.lx = NaN; this.squeeze = { x: 1, v: 0 }; this.rig.roll = 0;
    } else {
      this.drop = m.state === 'ceiling' ? 0 : Math.min(1, this.drop + dt / (m.state === 'dropping' ? 0.6 : 0.01));
      hang = 1 - this.drop;
      inner.position.set(m.x, m.y + hang * (CEIL - 0.05), m.z);
      springTo(this.squeeze, inLocker ? 0.5 : 1, dt, 300, 1);
      if (inLocker) {
        const l = this.map.lockers[m.lockerId];
        if (l) { inner.position.set(l.cx + 0.5, m.y, l.cz + 0.5); inner.rotation.set(0, Math.atan2(l.dx, l.dz), 0); }
        this.lx = NaN; this.rig.roll = 0;
      } else this.locomotion(dt, m, pose);
      inner.scale.set(this.squeeze.x, 1 - 2 * hang, this.squeeze.x);
      if (this.ooze > 0) {
        this.ooze = Math.max(0, this.ooze - dt);
        const k = ease(1 - this.ooze / OOZE);
        inner.scale.set(inner.scale.x * (0.6 + 0.4 * k), inner.scale.y * (1.6 - 0.6 * k), inner.scale.z * (0.6 + 0.4 * k));
        inner.position.addScaledVector(this.oozeDir, 0.5 * (1 - k));
      }
    }

    // the tail lies on the floor under him; on the ceiling the whole of it is mirrored up there with him
    if (dying) this.rastro.reset();
    this.rastro.push(inner.position.x, floorY, inner.position.z);
    const sy = 1 - 2 * hang;
    this.tail.scale.set(1, sy, 1); this.tail.position.set(0, floorY * (1 - sy) + hang * (CEIL - 0.05), 0);
    this.cauda.uniforms.uPulse.value = pose.pulse; this.cauda.uniforms.uConvulse.value = pose.convulse;
    this.cauda.update(this.rastro, pose.wave * Math.min(1, 0.25 + this.speed.x / 3), this.time, Math.max(0.3, SEAT + this.rig.riseNow), RASTRO_LEN * (1 - 0.85 * pose.coil));
    g.updateMatrixWorld(true);

    cam.getWorldPosition(_c); this.bb.mesh.worldToLocal(_c);
    this.rig.update(dt, pose, {
      camLocal: _c, down: [0, hang > 0.5 ? 1 : -1, 0], cycle: this.cycle, time: this.time,
      accel: inLocker || dying ? [0, 0, 0] : [this.yaw.v * this.speed.x * 0.5, 0, -this.accel],
    });
    this.smoke.update(dt, cam, inLocker ? (this.struggle > 0 ? 0.45 : 0.3) : 0.8, m.chasing || dying ? 2.2 : 1, undefined, 0.6);
  }

  /**
   * Turning, leaning and dragging: he turns with some weight, leans into his speed and banks into turns, and
   * surges forward each time the hands pull (the crawl cycle advances with the distance covered).
   */
  private locomotion(dt: number, m: MonsterLike, pose: Pose) {
    const inner = this.inner, fresh = Number.isNaN(this.lx);
    const moved = fresh ? 0 : Math.hypot(m.x - this.lx, m.z - this.lz);
    this.lx = m.x; this.lz = m.z;
    if (fresh) { this.yaw.x = inner.rotation.y; this.yaw.v = 0; } // e.g. leaving the locker: turn from where he faced
    springTo(this.yaw, this.yaw.x + wrapAngle(m.yaw - this.yaw.x), dt, m.state === 'windup' || m.state === 'dropping' ? 160 : 45, 0.85);
    inner.rotation.set(0, this.yaw.x, 0);
    const sp = dt > 0 ? Math.min(8, moved / dt) : 0;
    springTo(this.speed, sp, dt, 30, 1);
    this.cycle += moved / CRAWL_LEN + dt * CRAWL_IDLE;
    const c = this.cycle - Math.floor(this.cycle), pull = Math.sin(Math.PI * Math.max(0, (c - 0.4) / 0.6));
    springTo(this.surge, Math.min(1, this.speed.x / 4) * pull, dt, 60, 0.6);
    this.accel = dt > 0 ? Math.max(-30, Math.min(30, (this.speed.x - this.lastSpeed) / dt)) : 0; this.lastSpeed = this.speed.x;
    pose.lean += Math.min(0.25, this.speed.x * 0.04) + Math.max(-0.15, Math.min(0.15, this.accel * 0.015)) + this.surge.x * 0.1;
    this.rig.roll = Math.max(-0.25, Math.min(0.25, this.yaw.v * this.speed.x * 0.04)); // banks into turns
  }

  /** Meshes the renderer will draw for the monster (an InstancedMesh counts once). */
  drawCalls(): number {
    let n = 0;
    this.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }
  dispose() {
    this.bb.mesh.geometry.dispose(); this.material.dispose(); this.bb.mesh.skeleton.dispose();
    this.cauda.dispose(); this.smoke.dispose();
  }
}
