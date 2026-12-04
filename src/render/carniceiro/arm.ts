import * as THREE from 'three';
import type { ArmMode } from './choreo';
import type { Body } from './body';
import { springTo, type Spring } from '../anim';

export const ARMS = 5;
/** upper arm + forearm + palm + 5 fingers × 2 phalanges */
export const SEGMENTS_PER_ARM = 13;
export interface ArmAngles { shoulderX: number; shoulderZ: number; elbow: number; wrist: number; curl: number; reach: number }

const L_UP = 0.55, L_FORE = 0.5, L_PALM = 0.12, L_F1 = 0.11, L_F2 = 0.09;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);
const frac = (v: number) => v - Math.floor(v);
const TAU = Math.PI * 2;

/**
 * Joint angles for one arm. Bones hang along local -Y: negative shoulderX swings the arm
 * forward (+z), positive swings it back; shoulderZ opens it sideways (the caller mirrors it per side).
 */
export function armAngles(mode: ArmMode, t: number, phase: number, speed: number, cycle?: number): ArmAngles {
  const ph = phase * TAU;
  switch (mode) {
    case 'hang': return { shoulderX: 0.15 + 0.05 * Math.sin(t * 0.8 + ph), shoulderZ: 0.25, elbow: -0.3, wrist: 0.1, curl: 0.4, reach: 0.9 };
    case 'grope': return {
      shoulderX: -0.5 + 0.25 * Math.sin(t * 0.9 + ph), shoulderZ: 0.3 + 0.1 * Math.sin(t * 0.6 + ph / 2), elbow: -0.6 + 0.2 * Math.sin(t * 1.1 + phase),
      wrist: 0.2 * Math.sin(t * 1.3 + ph), curl: 0.45 + 0.25 * Math.sin(t * TAU * 0.4 + ph), reach: 1,
    };
    case 'reach': return { shoulderX: -1.4 + 0.08 * Math.sin(t * 2 + ph), shoulderZ: 0.15, elbow: -0.15, wrist: 0.15 * Math.sin(t * 3), curl: 0.3 + 0.2 * Math.sin(t * 7 + ph), reach: 1 };
    case 'crawl': {
      // reach out and plant (40% of the cycle), then drag the mass forward (60%)
      const c = frac((cycle ?? t / (1.2 / Math.max(0.5, speed))) + phase);
      if (c < 0.4) { const k = ease(c / 0.4); return { shoulderX: lerp(0.3, -1.6, k), shoulderZ: 0.35, elbow: -0.2, wrist: 0.2, curl: lerp(0, 0.6, k), reach: 1 }; }
      const k = (c - 0.4) / 0.6;
      return { shoulderX: lerp(-1.6, 0.3, k), shoulderZ: 0.35, elbow: -0.2 - 0.9 * Math.sin(Math.PI * k), wrist: 0.6, curl: 0.6, reach: 1 };
    }
    case 'spread': return { shoulderX: 0.9 + 0.05 * Math.sin(t * 9 + ph), shoulderZ: 1.3, elbow: -0.2, wrist: -0.3, curl: 0.02, reach: 1 };
    case 'limp': return { shoulderX: 0.35, shoulderZ: 0.15, elbow: -0.1, wrist: 0.3, curl: 0.4 + 0.05 * Math.sin(t + ph), reach: 0.8 };
    case 'thrash': return {
      shoulderX: -0.4 + 0.9 * Math.sin(t * 7 + ph) * Math.sin(t * 2.9 + phase), shoulderZ: 0.6 + 0.5 * Math.sin(t * 5.3 + ph), elbow: -0.8 + 0.6 * Math.sin(t * 8 + phase),
      wrist: Math.sin(t * 10 + ph), curl: 0.5 + 0.5 * Math.sin(t * 6 + ph), reach: 1,
    };
    case 'slam': {
      // raise slowly overhead (70%), smash down fast (30%)
      const c = frac(t / 0.55 + phase);
      const sx = c < 0.7 ? lerp(-0.9, -2.6, ease(c / 0.7)) : lerp(-2.6, -0.9, (c - 0.7) / 0.3);
      return { shoulderX: sx, shoulderZ: 0.3, elbow: -0.4, wrist: 0, curl: 0.85, reach: 1 };
    }
    case 'ceiling': return { shoulderX: -2.9 + 0.1 * Math.sin(t * 0.7 + ph), shoulderZ: 0.4, elbow: -0.3, wrist: 0.2 * Math.sin(t * 1.5 + ph), curl: 0.5 + 0.3 * Math.sin(t * 3 + ph), reach: 1 };
    case 'closeup': return { shoulderX: -1.25, shoulderZ: 0.95, elbow: -0.7, wrist: -0.3, curl: Math.max(0, 0.6 - t), reach: 1 };
  }
}

const BASE_ANCHORS: [number, number][] = [[0.12, 0.75], [0.88, 0.75], [0.2, 0.55], [0.8, 0.5], [0.04, 0.35]];
const FINGER_X = [-0.034, -0.017, 0, 0.017, 0.034], FINGER_SPREAD = [-0.25, -0.12, 0, 0.12, 0.25], FINGER_LEN = [0.8, 1, 1.1, 1, 0.9];
type Phase = 'out' | 'sink' | 'hidden' | 'emerge';

interface Hand { wrist: THREE.Object3D; f1: THREE.Object3D[]; f2: THREE.Object3D[] }
/** the joint angles each arm actually has: springs chasing armAngles(), so mode changes never snap and motion follows through */
interface Joints { sx: Spring; sz: Spring; el: Spring; wr: Spring; cu: Spring; re: Spring }
interface Arm extends Hand { shoulder: THREE.Object3D; elbow: THREE.Object3D; u: number; v: number; phase: number; life: Phase; lifeT: number; lifeDur: number; reach: number; j: Joints | null }

const _m = new THREE.Matrix4(), _seg = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0), _side = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** stiffness and damping per mode: calm arms drift and sway, violent ones snap with some whip; the elbow and wrist trail a little looser */
const SPRING: Record<ArmMode, [number, number]> = {
  hang: [25, 0.7], grope: [35, 0.75], reach: [60, 0.8], crawl: [130, 0.75], spread: [200, 0.65], limp: [20, 0.6],
  thrash: [220, 0.5], slam: [260, 0.6], ceiling: [30, 0.8], closeup: [140, 0.8],
};

/** Every arm of the monster, drawn as segments of one InstancedMesh (1 draw call). */
export class Arms {
  readonly mesh: THREE.InstancedMesh;
  private root = new THREE.Object3D();
  private arms: Arm[] = [];
  private gap: Hand[] = [];
  private fingersOnly = false; private gapAnchor = new THREE.Vector3(); private gapDir = new THREE.Vector3(0, 0, 1);
  private t = 0;

  constructor(private body: Body, count = ARMS, private rnd: () => number = Math.random) {
    const geo = new THREE.CylinderGeometry(1, 0.8, 1, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4e443b, roughness: 0.6, metalness: 0, emissive: 0x0a0605 });
    this.mesh = new THREE.InstancedMesh(geo, mat, count * SEGMENTS_PER_ARM);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const shoulder = new THREE.Object3D(), elbow = new THREE.Object3D();
      elbow.position.y = -L_UP; shoulder.add(elbow);
      const hand = this.makeHand(); hand.wrist.position.y = -L_FORE; elbow.add(hand.wrist);
      this.root.add(shoulder);
      const [u, v] = BASE_ANCHORS[i % BASE_ANCHORS.length];
      this.arms.push({ shoulder, elbow, ...hand, u, v, phase: (i % 2) * 0.5 + i * 0.07, life: 'out', lifeT: 0, lifeDur: 4 + rnd() * 10, reach: 1, j: null });
    }
    for (let k = 0; k < 2; k++) { const h = this.makeHand(); this.root.add(h.wrist); this.gap.push(h); }
  }
  private makeHand(): Hand {
    const wrist = new THREE.Object3D(), f1: THREE.Object3D[] = [], f2: THREE.Object3D[] = [];
    for (let f = 0; f < 5; f++) {
      const a = new THREE.Object3D(), b = new THREE.Object3D();
      a.position.set(FINGER_X[f], -L_PALM, 0); a.rotation.z = FINGER_SPREAD[f];
      b.position.y = -L_F1 * FINGER_LEN[f]; a.add(b); wrist.add(a); f1.push(a); f2.push(b);
    }
    return { wrist, f1, f2 };
  }
  /** Locker exit: only two hands' fingers poke out of the gap at `anchor`, pointing along `dir`. */
  setFingersOnly(on: boolean, anchor?: THREE.Vector3, dir?: THREE.Vector3) {
    this.fingersOnly = on;
    if (anchor) this.gapAnchor.copy(anchor);
    if (dir) this.gapDir.copy(dir).normalize();
  }
  private lifecycle(a: Arm, dt: number, calm: boolean) {
    a.lifeT += dt;
    if (!calm) { // in action every arm is out
      if (a.life !== 'out') { a.life = 'out'; a.lifeT = 0; a.lifeDur = 4 + this.rnd() * 10; }
      a.reach = Math.min(1, a.reach + dt * 2.5); return;
    }
    if (a.lifeT >= a.lifeDur) {
      a.lifeT = 0;
      if (a.life === 'out') { a.life = 'sink'; a.lifeDur = 0.8; }
      else if (a.life === 'sink') { a.life = 'hidden'; a.lifeDur = 0.5 + this.rnd() * 1.5; }
      else if (a.life === 'hidden') {
        a.life = 'emerge'; a.lifeDur = 0.6;
        const i = this.arms.indexOf(a), [u, v] = BASE_ANCHORS[i % BASE_ANCHORS.length];
        a.u = u + (this.rnd() - 0.5) * 0.1; a.v = v + (this.rnd() - 0.5) * 0.2;
      } else { a.life = 'out'; a.lifeDur = 6 + this.rnd() * 8; }
    }
    const k = Math.min(1, a.lifeT / a.lifeDur);
    a.reach = a.life === 'out' ? 1 : a.life === 'sink' ? 1 - k : a.life === 'hidden' ? 0 : k;
  }
  private poseHand(h: Hand, curl: number) {
    for (let f = 0; f < 5; f++) { h.f1[f].rotation.x = curl * 1.2; h.f2[f].rotation.x = curl * 1.4; }
  }
  /** `cycle`: crawl cycle position, advanced by the distance moved (else it runs on the clock) */
  update(dt: number, mode: ArmMode, speed: number, time: number, cycle?: number) {
    this.t += dt;
    const [k, z] = SPRING[mode];
    const calm = mode === 'hang' || mode === 'grope' || mode === 'limp' || mode === 'ceiling';
    for (const a of this.arms) {
      this.lifecycle(a, dt, calm);
      const g0 = armAngles(mode, time, a.phase, speed, cycle);
      if (!a.j) a.j = { sx: { x: g0.shoulderX, v: 0 }, sz: { x: g0.shoulderZ, v: 0 }, el: { x: g0.elbow, v: 0 }, wr: { x: g0.wrist, v: 0 }, cu: { x: g0.curl, v: 0 }, re: { x: g0.reach, v: 0 } };
      const j = a.j;
      springTo(j.sx, g0.shoulderX, dt, k, z); springTo(j.sz, g0.shoulderZ, dt, k, z); springTo(j.el, g0.elbow, dt, k * 0.8, z * 0.8); springTo(j.wr, g0.wrist, dt, k * 0.7, z * 0.7); springTo(j.cu, g0.curl, dt, k, z); springTo(j.re, g0.reach, dt, 40, 1);
      const g = { shoulderX: j.sx.x, shoulderZ: j.sz.x, elbow: j.el.x, wrist: j.wr.x, curl: j.cu.x, reach: j.re.x }, side = Math.sin(a.u * Math.PI * 2) >= 0 ? 1 : -1, r = Math.max(1e-4, a.reach * g.reach);
      this.body.surface(a.u, a.v, a.shoulder.position);
      a.shoulder.position.multiplyScalar(0.85 + 0.15 * r);
      a.shoulder.rotation.set(g.shoulderX, 0, g.shoulderZ * side);
      a.shoulder.scale.setScalar(r);
      a.elbow.rotation.x = g.elbow; a.wrist.rotation.x = g.wrist;
      this.poseHand(a, g.curl);
    }
    this.gap.forEach((h, k) => {
      _side.set(0, 1, 0).cross(this.gapDir).normalize();
      h.wrist.position.copy(this.gapAnchor).addScaledVector(_side, k ? 0.12 : -0.12).addScaledVector(this.gapDir, -0.05 + 0.04 * Math.sin(this.t * 5 + k * 2));
      h.wrist.quaternion.setFromUnitVectors(_down, this.gapDir);
      this.poseHand(h, 0.45 + 0.4 * Math.sin(this.t * 6 + k * 1.7));
    });
    this.root.updateMatrixWorld(true);
    let i = 0;
    const put = (joint: THREE.Object3D, len: number, rx: number, rz: number) => {
      _seg.compose(_p.set(0, -len / 2, 0), _q.identity(), _s.set(rx, len, rz));
      this.mesh.setMatrixAt(i++, _m.multiplyMatrices(joint.matrixWorld, _seg));
    };
    const hide = (n: number) => { for (let k = 0; k < n; k++) this.mesh.setMatrixAt(i++, ZERO); };
    const fingers = (h: Hand) => { for (let f = 0; f < 5; f++) { put(h.f1[f], L_F1 * FINGER_LEN[f], 0.011, 0.011); put(h.f2[f], L_F2 * FINGER_LEN[f], 0.009, 0.009); } };
    this.arms.forEach((a, n) => {
      if (this.fingersOnly) { hide(3); if (n < 2) fingers(this.gap[n]); else hide(10); return; }
      put(a.shoulder, L_UP, 0.06, 0.055); put(a.elbow, L_FORE, 0.045, 0.042); put(a.wrist, L_PALM, 0.05, 0.02);
      fingers(a);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
