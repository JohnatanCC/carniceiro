import * as THREE from 'three';
import type { BBMesh, V3 } from '../bbmodel';
import { springTo, smoothNoise, type Spring } from '../anim';
import { CORPOS, MAOS_MORTE, PREFIXOS, type Corpo } from './ossos';
import { novoPendulo, stepPendulo, type Pendulo } from './pendulo';
import type { MaosModo, Pose } from './choreo';
import { maoEm } from './morte';

/**
 * Drives the bones of the Carniceiro's model: everything is an offset on top of the rest pose saved in the
 * Blockbench file, reached through damped springs. Bones are found by name (ossos.ts); a missing one is skipped.
 * Model space: the front is −z, +x is the "esq" side, 1 unit = 1 m.
 */
const sp = (): Spring => ({ x: 0, v: 0 });
const clampA = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const LOOK_MAX = 1.22, JAW_RAD = 0.62, GRAB = 0.32;
/** how fast each face turns to the dreamer (spring stiffness): the top one first, the others late */
const LOOK_K: Record<Corpo, number> = { topo: 60, esq: 12, dir: 5 };
interface Head { neck?: THREE.Bone; head?: THREE.Bone; jaw?: THREE.Bone; yaw: Spring; pitch: Spring; sy: Spring; sz: Spring; ty: number; tz: number; hold: number; next: number; open: Spring; scream: number; phase: number }
interface Arm { corpo: Corpo; k: number; side: number; ombro: THREE.Bone; cot?: THREE.Bone; mao?: THREE.Bone; dedos: THREE.Bone[]; polegares: THREE.Bone[]; sx: Spring; sz: Spring; sy: Spring; ex: Spring; hx: Spring; curl: Spring; seed: number }
interface Strand { root: THREE.Bone; tip?: THREE.Bone; p: Pendulo; stiff: number }
/** shoulder forward (sx), outward (sz) and, once raised, swung inward (yin); elbow bend (ex), wrist (hx), finger curl */
interface ArmPose { sx: number; sz: number; ex: number; hx: number; curl: number; yin?: number }
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _r = new THREE.Matrix4(), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);
const frac = (v: number) => v - Math.floor(v), ease = (k: number) => k * k * (3 - 2 * k);

export class Rig {
  /** how open each mouth is now (0 shut, 1 the scream) */
  readonly jawOpen: Record<Corpo, number> = { topo: 0, esq: 0, dir: 0 };
  /** radians the top body banks into a turn (set by the view) */
  roll = 0;
  /** seconds into the death scene (morte.ts), which raises the six hands out of the goo; null keeps them hidden */
  morteT: number | null = null;
  private lean = sp(); private spread = sp(); private reach = sp(); private rise = sp(); private rollS = sp();
  private heads = {} as Record<Corpo, Head>;
  private arms: Arm[] = []; private strands: Strand[] = [];
  /** the lunge: seconds left of the grab that snaps the open arms shut, and the hands mode seen last frame */
  private grab = 0; private lastMaos: MaosModo | null = null;

  constructor(private bb: BBMesh, private rnd: () => number = Math.random) {
    const B = (n: string) => bb.bones.get(n);
    CORPOS.forEach((c, i) => { this.heads[c] = { neck: B(`pescoco_${c}`), head: B(`cabeca_${c}`), jaw: B(`queixo_${c}`), yaw: sp(), pitch: sp(), sy: sp(), sz: sp(), ty: 0, tz: 0, hold: 0, next: 0.5 + rnd(), open: sp(), scream: 0, phase: i * 2.1 }; });
    for (const c of CORPOS) for (let k = 1; B(`ombro_${c}_${k}`); k++) {
      const tag = `${c}_${k}_`, pick = (p: string) => [...bb.bones.entries()].filter(([n]) => n.startsWith(p + tag)).map(([, b]) => b);
      this.arms.push({ corpo: c, k, side: c === 'esq' ? 1 : c === 'dir' ? -1 : k % 2 ? 1 : -1, ombro: B(`ombro_${c}_${k}`)!, cot: B(`cotovelo_${c}_${k}`), mao: B(`mao_${c}_${k}`), dedos: pick(PREFIXOS.dedo), polegares: pick(PREFIXOS.polegar), sx: sp(), sz: sp(), sy: sp(), ex: sp(), hx: sp(), curl: sp(), seed: this.arms.length * 7.3 + 1 });
    }
    for (const [n, b] of bb.bones) if ((n.startsWith(PREFIXOS.mecha) || n.startsWith(PREFIXOS.tira)) && !n.endsWith('_ponta')) this.strands.push({ root: b, tip: B(n + '_ponta'), p: novoPendulo(), stiff: n.startsWith(PREFIXOS.tira) ? 0.7 : 1 });
    this.deathHands(0);
  }
  bone(name: string): THREE.Bone | undefined { return this.bb.bones.get(name); }
  /** World position of a named bone (the origin when the model lacks it). */
  bonePos(name: string, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bb.bones.get(name); if (!b) return out.set(0, 0, 0);
    b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld);
  }
  /** One body (or all of them) screams: the jaw drops past the pose for `secs`. */
  scream(corpo: Corpo | 'todos', secs = 0.9) { for (const c of CORPOS) if (corpo === 'todos' || corpo === c) this.heads[c].scream = Math.max(this.heads[c].scream, secs); }
  /** where the bodies sit above the floor right now, in metres on top of the rest height */
  get riseNow() { return this.rise.x; }

  /**
   * The hands of the death scene: shrunk to nothing inside the goo until morteT raises them; they come up unfolding,
   * sway cocked back, and each strike whips the whole arm forward and down onto the dreamer.
   */
  private deathHands(time: number) {
    for (let j = 1; j <= MAOS_MORTE; j++) {
      const root = this.bb.bones.get(`morte_${j}`); if (!root) continue;
      const rest = this.bb.rest.get(root.name)!, { subida, golpe } = this.morteT === null ? { subida: 0, golpe: 0 } : maoEm(j - 1, this.morteT);
      root.position.set(rest.p.x, rest.p.y - (1 - subida) * 0.7, rest.p.z);
      root.scale.setScalar(Math.max(1e-4, Math.min(1, subida * 1.6)));
      if (subida <= 0) continue;
      const sway = Math.sin(time * 3.1 + j * 1.7), fold = 1 - subida;
      this.turn(root, 0.14 + 0.07 * sway - golpe * 1.5 - fold * 0.5, 0, 0.06 * Math.cos(time * 2.3 + j));
      this.turn(this.bb.bones.get(`morte_cotovelo_${j}`), 0.3 + 0.1 * sway - golpe * 0.55 - fold * 1.3, 0, 0);
      this.turn(this.bb.bones.get(`morte_mao_${j}`), -golpe * 0.4, 0, 0);
    }
  }
  /** bone = rest pose turned by (x, y, z) in its own frame */
  private turn(b: THREE.Bone | undefined, x: number, y: number, z: number, order: THREE.EulerOrder = 'ZYX') {
    if (!b) return; const rest = this.bb.rest.get(b.name)!;
    b.quaternion.copy(rest.q).multiply(_q.setFromEuler(_e.set(x, y, z, order)));
  }
  /** the parent's frame of `b`, at its rest pose, relative to the model: fills _m and its inverse _inv */
  private restFrame(b: THREE.Bone) {
    const rest = this.bb.rest.get(b.name)!, parent = b.parent!;
    _m.copy(this.bb.mesh.matrixWorld).invert().multiply(parent.matrixWorld).multiply(_r.compose(rest.p, rest.q, ONE));
    _inv.copy(_m).invert();
  }

  update(dt: number, pose: Pose, o: { camLocal: THREE.Vector3 | null; down: V3; accel: V3; cycle: number; time: number }) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const time = Number.isFinite(o.time) ? o.time : 0, cycle = Number.isFinite(o.cycle) ? o.cycle : 0;
    this.bb.mesh.updateMatrixWorld(true);          // last frame's pose: good enough to aim heads and hang hair
    if (this.lastMaos === 'aberto' && pose.maos !== 'aberto') this.grab = GRAB;   // arms thrown open always end in a grab
    this.lastMaos = pose.maos; this.grab = Math.max(0, this.grab - dt);
    const g = this.grab > 0;                       // the grab: the side bodies clap shut with the arms
    springTo(this.lean, pose.lean, dt, 50, 0.75); springTo(this.spread, g ? Math.min(pose.spread, -0.2) : pose.spread, dt, g ? 400 : 50, g ? 0.9 : 0.7); springTo(this.reach, g ? Math.max(pose.reach, 0.4) : pose.reach, dt, g ? 400 : 50, g ? 0.9 : 0.7);
    springTo(this.rise, pose.rise, dt, 40, 0.8); springTo(this.rollS, this.roll, dt, 40, 0.8);
    const shake = pose.convulse * 0.12, base = this.bb.bones.get('base');
    if (base) { const r = this.bb.rest.get('base')!; base.position.set(r.p.x, r.p.y + this.rise.x, r.p.z); }
    this.turn(this.bone('tronco_topo'), -this.lean.x + shake * smoothNoise(time * 9, 1), shake * smoothNoise(time * 8, 2), this.rollS.x);
    this.turn(this.bone('peito_topo'), -this.lean.x * 0.45, 0, 0);
    for (const [c, m] of [['esq', 1], ['dir', -1]] as [Corpo, number][]) {
      this.turn(this.bone(`tronco_${c}`), -this.reach.x * 0.6 - this.lean.x * 0.35 + shake * smoothNoise(time * 10, 3 + m), 0, -m * this.spread.x + shake * smoothNoise(time * 7, 5 + m));
      this.turn(this.bone(`peito_${c}`), -this.reach.x * 0.4, 0, 0);
    }
    for (const c of CORPOS) this.updateHead(dt, c, pose, o.camLocal, time);
    for (const a of this.arms) this.updateArm(dt, a, g ? 'agarrar' : pose.maos, time, cycle, g ? 6 : 1);
    for (const s of this.strands) this.updateStrand(dt, s, o.down, o.accel);
    this.deathHands(time);
  }

  private updateHead(dt: number, c: Corpo, pose: Pose, cam: THREE.Vector3 | null, time: number) {
    const h = this.heads[c]; let ty = 0, tp = 0;
    if (cam && pose.attention > 0 && h.neck?.parent) {
      this.restFrame(h.neck); _v.copy(cam).applyMatrix4(_inv);
      if (_v.lengthSq() > 1e-6) { ty = clampA(Math.atan2(-_v.x, -_v.z), LOOK_MAX) * pose.attention; tp = clampA(Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), LOOK_MAX) * pose.attention; }
    }
    springTo(h.yaw, ty, dt, LOOK_K[c], 0.8); springTo(h.pitch, tp, dt, LOOK_K[c], 0.8);
    // neck snaps: a sudden crooked angle held a moment, then let go
    if (h.hold > 0) { h.hold -= dt; if (h.hold <= 0) { h.ty = 0; h.tz = 0; } }
    if (pose.snaps > 0) {
      h.next -= dt * pose.snaps;
      if (h.next <= 0) { const s = () => (this.rnd() < 0.5 ? -1 : 1); h.ty = s() * (0.35 + this.rnd() * 0.7); h.tz = s() * (0.25 + this.rnd() * 0.5); h.hold = 0.12 + this.rnd() * 0.4; h.next = 0.5 + this.rnd(); }
    }
    springTo(h.sy, h.ty, dt, 3000, 0.55); springTo(h.sz, h.tz, dt, 3000, 0.55);
    this.turn(h.neck, h.pitch.x * 0.4, h.yaw.x * 0.5 + h.sy.x * 0.5, h.sz.x * 0.5, 'YXZ');
    this.turn(h.head, h.pitch.x * 0.6, h.yaw.x * 0.5 + h.sy.x * 0.5, h.sz.x * 0.5, 'YXZ');
    h.scream = Math.max(0, h.scream - dt);
    const want = Math.max(pose.jaw, h.scream > 0 ? 1.1 : 0) + pose.tremor * 0.05 * Math.sin(time * 31 + h.phase) * (pose.jaw > 0.02 ? 1 : 0);
    springTo(h.open, want, dt, h.scream > 0 ? 520 : 260, 0.6); // a scream snaps the mouth open
    this.jawOpen[c] = h.open.x;
    this.turn(h.jaw, -Math.max(0, h.open.x) * JAW_RAD, 0, 0);
  }

  /** targets for one arm in a hands mode */
  private armPose(a: Arm, mode: MaosModo, time: number, cycle: number): ArmPose {
    const n = (f: number, s: number) => smoothNoise(time * f, a.seed + s), top = a.corpo === 'topo';
    // how far this body's chest tips forward: a limp arm hangs plumb and a raised one is raised in the world, so both undo it
    const tip = top ? this.lean.x * 1.45 : this.reach.x + this.lean.x * 0.35;
    const hang: ArmPose = { sx: tip + 0.03 + 0.04 * n(0.4, 1), sz: 0.03 * n(0.3, 2), ex: 0.07, hx: 0.06, curl: 0.4 + 0.12 * n(0.6, 3) };
    switch (mode) {
      case 'pendurado': return hang;
      case 'teto': return { ...hang, sx: 0.15 + 0.1 * n(0.3, 1), curl: 0.3 + 0.3 * Math.sin(time * 0.9 + a.seed) };
      case 'tatear': return { sx: 0.35 + 0.3 * n(0.4, 1), sz: 0.15 * n(0.35, 2), ex: 0.45 + 0.25 * n(0.5, 4), hx: -0.2, curl: 0.35 + 0.35 * Math.sin(time * 1.3 + a.seed) };
      case 'alcancar': return a.corpo === 'esq' || (top && a.k === 1) ? { sx: 1.15 + 0.15 * n(0.5, 1), sz: 0.05, ex: 0.25, hx: -0.2, curl: 0.1 + 0.3 * Math.sin(time * 1.7 + a.seed) } : hang;
      case 'rastejar': {
        // the chase: every hand thrown up above its shoulder, clawing the air towards the dreamer, one side then the other
        if (top) return { sx: tip + 2.25 + 0.22 * Math.sin(cycle * 6.283 + a.k * 3), sz: 0.12, ex: 0.35 + 0.15 * n(1.2, 4), hx: -0.35, curl: 0.3 + 0.35 * n(1.5, 3) };
        const ph = 6.283 * (cycle + (a.corpo === 'dir' ? 0.5 : 0) + a.k * 0.11), s = Math.sin(ph), c = Math.cos(ph);
        return { sx: tip + 2.2 + 0.6 * s, sz: 0.1, ex: 0.5 - 0.4 * c, hx: -0.3, curl: 0.2 + 0.5 * Math.max(0, -c) };
      }
      case 'aberto': return { sx: -0.5, sz: 0.85, ex: 0.25, hx: -0.4, curl: -0.15 };
      case 'caido': return { sx: 0.02, sz: 0, ex: 0.05, hx: 0.1, curl: 0.45 };
      case 'debater': return { sx: 0.6 + 1.1 * n(5, 1), sz: 0.5 + 0.5 * n(4, 2), ex: 0.6 + 0.5 * n(6, 4), hx: 0.5 * n(5, 5), curl: 0.5 + 0.5 * n(4, 3) };
      case 'golpear': {
        const u = frac(time * 2.3 + (a.corpo === 'dir' ? 0.5 : 0) + a.k * 0.07);
        return { sx: u < 0.7 ? 0.6 + 1.7 * ease(u / 0.7) : 2.3 - 1.8 * ((u - 0.7) / 0.3), sz: 0.1, ex: 0.5, hx: -0.2, curl: 0.9 };
      }
      case 'agarrar': return { sx: 1.45, sz: 0.1, ex: 0.35, hx: -0.5, curl: 0.85, yin: top ? 0.25 : 1.1 };   // the side bodies lean out, so their arms swing in to meet
    }
  }
  private updateArm(dt: number, a: Arm, mode: MaosModo, time: number, cycle: number, fast = 1) {
    const t = this.armPose(a, mode, time, cycle), w = a.corpo !== 'topo' && a.k > 2 ? 0.7 : 1;   // the odd extra arms move less
    const k = 70 * fast, z = fast > 1 ? 0.9 : 0.6;
    springTo(a.sx, t.sx * w, dt, k, z); springTo(a.sz, t.sz * w, dt, k, z); springTo(a.sy, t.yin ?? 0, dt, k, z); springTo(a.ex, t.ex, dt, k, z); springTo(a.hx, t.hx, dt, k, z); springTo(a.curl, t.curl, dt, 60 * fast, 0.7);
    this.turn(a.ombro, a.sx.x, a.sy.x * a.side, a.sz.x * a.side);
    this.turn(a.cot, a.ex.x, 0, 0); this.turn(a.mao, a.hx.x, 0, 0);
    for (const d of a.dedos) this.turn(d, -a.curl.x * 0.55, 0, 0);
    for (const d of a.polegares) this.turn(d, -a.curl.x * 0.4, 0, 0);
  }
  private updateStrand(dt: number, s: Strand, down: V3, accel: V3) {
    if (!s.root.parent) return;
    this.restFrame(s.root);
    _d.set(down[0], down[1], down[2]).transformDirection(_inv); _a.set(accel[0], accel[1], accel[2]);
    const al = _a.length(); if (al > 1e-6 && Number.isFinite(al)) _a.transformDirection(_inv).multiplyScalar(al); else _a.set(0, 0, 0);
    stepPendulo(s.p, [_d.x, _d.y, _d.z], [_a.x, _a.y, _a.z], dt, s.stiff);
    this.turn(s.root, s.p.ax.x, 0, s.p.az.x, 'XYZ'); this.turn(s.tip, s.p.bx.x, 0, s.p.bz.x, 'XYZ');
  }
}
