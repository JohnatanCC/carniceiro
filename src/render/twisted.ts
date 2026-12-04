import * as THREE from 'three';
import type { Twisted, TState } from '../sim/twisted';
import { springTo, smoothNoise, track, wrapAngle, type Spring } from './anim';

/**
 * O Retorcido, built from boxes and stretched spheres: a thin naked body bent forward, limbs too long,
 * and instead of a head a long lump of flesh hanging off the neck, the trunk bound with dark straps.
 *
 * Animation: every pose value is a damped spring (no snaps, follow-through on violent moves); the legs
 * step with two-bone IK and feet that stay planted for the distance actually walked (no sliding); arms
 * swing like pendulums; the flesh head lags and wobbles; small smooth tremors and sudden jerks on top.
 */
export interface Pose {
  /** 0 standing, 1 lying curled on its side, -1 lying on its back */
  lie: number;
  /** hip height (m) while standing */
  hip: number;
  spine: number; chest: number; neck: number; head: number;
  /** shoulder forward swing, shoulder spread, elbow bend, finger curl (walking adds the swing) */
  sh: number; spread: number; elbow: number; curl: number;
  /** leg angles used when not standing on its feet (lying, in the air) */
  hipF: number; knee: number;
  /** 1 = feet planted by IK, 0 = the leg angles above */
  ik: number;
  /** neutral foot position: forward offset and half-width (m) */
  footZ: number; width: number;
  /** tremor and jerk amount */
  twitch: number;
}
const P = (o: Partial<Pose>): Pose => ({ lie: 0, hip: 0.86, spine: 0.55, chest: 0.35, neck: 0.5, head: 0.6, sh: 0.3, spread: 0.15, elbow: 0.4, curl: 0.35, hipF: 0.15, knee: 0.3, ik: 1, footZ: 0.05, width: 0.13, twitch: 0, ...o });
export const POSES: Record<TState, Pose> = {
  asleep: P({ lie: 1, spine: 0.4, chest: 0.4, neck: 0.3, head: 0.2, sh: 1.4, spread: 0.5, elbow: 1.6, curl: 0.9, hipF: 1.2, knee: 1.9, ik: 0, twitch: 0.08 }),
  waking: P({ hip: 0.7, spine: 1.0, chest: 0.5, neck: 0.2, sh: 0.9, spread: 0.6, elbow: 0.3, twitch: 0.6 }),
  rising: P({ hip: 0.75, spine: 0.95, chest: 0.5, neck: 0.3, sh: 0.7, spread: 0.5, elbow: 0.4, twitch: 0.5 }),
  chase: P({ hip: 0.84, spine: 0.75, chest: 0.45, neck: 0.55, head: 0.7, sh: 0.5, spread: 0.2, elbow: 0.5, curl: 0.5, twitch: 0.18 }),
  home: P({ hip: 0.88, spine: 0.6, chest: 0.35, sh: 0.25, elbow: 0.3, curl: 0.3, twitch: 0.08 }),
  recoil: P({ hip: 0.82, spine: -0.15, chest: -0.25, neck: 0.9, head: 0.9, sh: -0.3, spread: 0.9, elbow: 1.2, curl: 0.1, footZ: -0.1, twitch: 0.6 }),
  dodge: P({ hip: 0.68, spine: 0.85, chest: 0.4, neck: 0.4, sh: 0.2, spread: 1.0, elbow: 0.9, curl: 0.7, width: 0.22, twitch: 0.4 }),
  windup: P({ hip: 0.6, spine: 1.15, chest: 0.5, neck: 0.1, head: 0.4, sh: -0.9, spread: 0.7, elbow: 0.4, curl: 0.95, footZ: -0.05, width: 0.2, twitch: 0.3 }),
  lunge: P({ hip: 0.8, spine: 1.35, chest: 0.2, neck: -0.2, head: 0.2, sh: 2.3, spread: 0.25, elbow: 0.05, curl: -0.2, hipF: -0.5, knee: 0.4, ik: 0, twitch: 0.1 }),
  recover: P({ hip: 0.82, spine: 0.9, chest: 0.5, neck: 0.6, sh: 0.6, spread: 0.3, elbow: 0.6, curl: 0.4, twitch: 0.35 }),
  down: P({ lie: -1, spine: 0.05, chest: 0.05, neck: 0.1, head: 0.2, sh: 2.4, spread: 1.0, elbow: 0.3, curl: 0.6, hipF: 0.1, knee: 0.4, ik: 0 }),
};
/** Scripted moves keyed by seconds in the state: waking up curled on its side, falling, getting up off its back. */
export const TRACKS: Partial<Record<TState, [number, Partial<Pose>][]>> = {
  waking: [[0, POSES.asleep], [0.18, { ...POSES.asleep, spine: 0.1, chest: 0.0, sh: 0.6, elbow: 0.6, knee: 1.0, hipF: 0.5, twitch: 1 }],
    [0.5, { lie: 0.55, spine: 1.3, chest: 0.6, neck: -0.2, sh: 1.7, spread: 0.4, elbow: 0.2, curl: 0.8, hipF: 1.4, knee: 2.0, ik: 0, twitch: 0.7 }],
    [0.85, { lie: 0, hip: 0.66, spine: 1.15, ik: 0.7, sh: 1.0, twitch: 0.6 }], [1.0, { ik: 1 }]],
  down: [[0, { lie: 0, hip: 0.5, spine: 0.9, chest: 0.4, neck: 0.9, head: 0.9, sh: -0.4, spread: 0.9, elbow: 0.9, curl: 0.1, ik: 1, twitch: 0.5 }],
    [0.28, { lie: -0.45, hip: 0.4, spine: 0.4, sh: 0.6, spread: 1.0, hipF: 0.9, knee: 1.5, ik: 0, twitch: 0.3 }], [0.6, POSES.down]],
  rising: [[0, POSES.down], [0.55, { lie: -0.7, spine: 1.3, chest: 0.7, neck: 0.4, head: 0.5, sh: 1.2, spread: 0.4, elbow: 0.5, hipF: 1.5, knee: 2.2, ik: 0, twitch: 0.4 }],
    [1.05, { lie: -0.22, hip: 0.5, spine: 1.5, chest: 0.6, sh: 1.8, spread: 0.3, elbow: 0.2, hipF: 1.6, knee: 2.3, ik: 0, twitch: 0.5 }], [1.5, { ik: 1 }]],
};
/** Spring stiffness and damping per state: violent moves are stiffer, a hit whiplashes, a fall bounces a little. */
const SPRING: Partial<Record<TState, [number, number]>> = {
  asleep: [30, 1], lunge: [130, 0.7], windup: [120, 0.8], recoil: [200, 0.5], down: [140, 0.55], waking: [110, 0.85], rising: [110, 0.85], dodge: [110, 0.75], chase: [80, 0.85],
};
const KEYS = Object.keys(POSES.chase) as (keyof Pose)[];

export function blendPose(cur: Pose, to: Pose, k: number): Pose {
  const out = { ...cur };
  for (const key of KEYS) out[key] = cur[key] + (to[key] - cur[key]) * k;
  return out;
}
/** Pose the body heads for at `t` s into `state`. */
/** Per-value keyframes of each scripted move, built once: a value missing from a key holds the one before; the last key ends on the state's pose. */
const TRACK_KEYS: Partial<Record<TState, Record<keyof Pose, [number, number][]>>> = {};
for (const [state, keys] of Object.entries(TRACKS) as [TState, [number, Partial<Pose>][]][]) {
  const base = POSES[state], per = {} as Record<keyof Pose, [number, number][]>;
  for (const key of KEYS) {
    let last = base[key];
    per[key] = keys.map(([time, p], i): [number, number] => { last = p[key] ?? (i === keys.length - 1 ? base[key] : last); return [time, last]; });
  }
  TRACK_KEYS[state] = per;
}
const _scripted = { ...POSES.chase };
/** Pose the body heads for at `t` s into `state` (read it before the next call: scripted poses share one object). */
export function targetPose(state: TState, t: number): Pose {
  const per = TRACK_KEYS[state];
  if (!per) return POSES[state];
  for (const key of KEYS) _scripted[key] = track(per[key], t);
  return _scripted;
}

/** thigh, shin (m) */
const L1 = 0.5, L2 = 0.48;
/**
 * Two-bone IK for a leg hanging from the hip: foot at (fx, fy, fz) relative to the hip joint (y up, z forward).
 * Returns the forward swing of the thigh from straight down, the knee bend, and the sideways roll.
 */
export function legIK(fx: number, fy: number, fz: number): [number, number, number] {
  // the roll is applied in the parent frame (Euler order ZXY on the thigh), so it swings the whole leg towards +x
  const roll = Math.atan2(fx, -fy), down = Math.hypot(fx, fy);
  const d = Math.min((L1 + L2) * 0.999, Math.max(0.1, Math.hypot(down, fz)));
  const a1 = Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
  return [Math.atan2(fz, down) + a1, bend, roll];
}

/** metres walked per full step cycle (two steps), slow → fast; feet stay planted for half of it */
const CYCLE_SLOW = 0.9, CYCLE_FAST = 1.3, STANCE = 0.5;
const frac = (v: number) => v - Math.floor(v);
/** metres per step cycle at this speed; side-steps are shorter so the legs never cross */
const cycleLen = (speed: number, side: number) => (CYCLE_SLOW + (CYCLE_FAST - CYCLE_SLOW) * clamp(speed / 3.6, 0, 1)) * (1 - 0.45 * clamp(Math.abs(side) / Math.max(speed, 1e-3), 0, 1));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** foot displacement along the walk and its lift, at cycle position u (0..1) for a step of length S */
function footCycle(u: number, S: number, lift: number): [number, number] {
  if (u < STANCE) return [S / 2 - (S * u) / STANCE, 0];
  const f = (u - STANCE) / (1 - STANCE), e = f * f * (3 - 2 * f);
  return [-S / 2 + S * e, lift * Math.sin(Math.PI * f)];
}

interface Limb { a: THREE.Object3D; b: THREE.Object3D; c: THREE.Object3D; fingers: THREE.Object3D[] }
type Springs = Record<keyof Pose, Spring>;
interface View {
  root: THREE.Group; body: THREE.Group; hips: THREE.Object3D; spine: THREE.Object3D; chest: THREE.Object3D; neck: THREE.Object3D; head: THREE.Object3D;
  arms: Limb[]; legs: Limb[]; seed: number; t: number;
  /** pose springs, root yaw, smoothed local velocity (side, forward), moving weight, arm pendulums, head wobble */
  sp: Springs; yaw: Spring; vx: Spring; vz: Spring; walk: Spring; swing: Spring[]; jig: Spring;
  phase: number; lx: number; lz: number; lastVz: number; acc: Spring; jerkIn: number; state: TState | null;
  /** seconds in the current state, by the view's own clock (kept in step with the sim's) */
  stateT: number;
  /** the sim's state clock last frame: if it goes back, the state started again */
  lastEt: number;
}
const JERK_KEYS: (keyof Pose)[] = ['neck', 'head', 'sh', 'spread', 'chest', 'elbow', 'curl'];

export class TwistedView {
  readonly group = new THREE.Group();
  private views: View[] = [];
  private box = new THREE.BoxGeometry(1, 1, 1);
  private ball = new THREE.SphereGeometry(1, 9, 7);
  /** limb bone: tapers towards its end */
  private cyl = new THREE.CylinderGeometry(0.38, 0.55, 1, 6);
  private skin = new THREE.MeshLambertMaterial({ color: 0x4f4944, emissive: 0x070605 });
  private flesh = new THREE.MeshLambertMaterial({ color: 0x431311, emissive: 0x0c0202 });
  private strap = new THREE.MeshLambertMaterial({ color: 0x1b1715, emissive: 0x050404 });

  /** `grime` mottles the skin, `blood` the flesh (optional: tests run without textures) */
  constructor(private list: Twisted[], tex?: { grime?: THREE.Texture; blood?: THREE.Texture }) {
    if (tex?.grime) { this.skin.map = tex.grime; this.skin.color.set(0x8a8079); }
    if (tex?.blood) { this.flesh.map = tex.blood; this.flesh.color.set(0xd0675c); }
    for (const e of list) this.views.push(this.build(e));
  }
  /** A box of size (w,len,d) hanging from `parent` along +Y. */
  private seg(parent: THREE.Object3D, mat: THREE.Material, w: number, len: number, d: number, y0 = 0, round = false) {
    const m = new THREE.Mesh(round ? this.cyl : this.box, mat); m.scale.set(w, len, d); m.position.y = y0 + len / 2; parent.add(m); return m;
  }
  private blob(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const m = new THREE.Mesh(this.ball, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
  }
  private joint(parent: THREE.Object3D, x: number, y: number, z = 0) { const j = new THREE.Object3D(); j.position.set(x, y, z); parent.add(j); return j; }
  /** Two-part limb (upper and lower) of the given lengths, then a hand or a foot. */
  private limb(parent: THREE.Object3D, x: number, y: number, l1: number, l2: number, w: number, hand: boolean, name: string): Limb {
    const a = this.joint(parent, x, y); a.rotation.x = Math.PI; a.name = name; // hangs down
    if (!hand) a.rotation.order = 'ZXY'; // legs: the IK roll swings the whole leg sideways, in the hip's frame
    this.seg(a, this.skin, w * 1.6, l1, w * 1.5, 0, true);
    this.blob(a, this.skin, 0, l1, 0, w * 0.6, w * 0.6, w * 0.6); // knuckly joint
    const b = this.joint(a, 0, l1); b.name = name + 'Mid'; this.seg(b, this.skin, w * 1.3, l2, w * 1.2, 0, true);
    const c = this.joint(b, 0, l2); c.name = name + 'End'; const fingers: THREE.Object3D[] = [];
    if (hand) for (const fx of [-0.03, -0.01, 0.01, 0.03]) { const f = this.joint(c, fx, 0); f.rotation.x = 0.3; this.seg(f, this.skin, 0.022, 0.2, 0.022, 0, true); fingers.push(f); }
    else this.seg(c, this.skin, w, 0.04, 0.2, 0).position.z = -0.06; // toes forward (the limb hangs flipped)
    return { a, b, c, fingers };
  }
  private build(e: Twisted): View {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const hips = this.joint(body, 0, 0.98);
    this.blob(hips, this.skin, 0, 0, 0, 0.15, 0.09, 0.11);
    const spine = this.joint(hips, 0, 0.04);
    this.seg(spine, this.skin, 0.2, 0.5, 0.13);
    for (let i = 0; i < 5; i++) this.blob(spine, this.skin, 0, 0.06 + i * 0.09, -0.07, 0.025, 0.03, 0.03); // vertebrae through the skin
    this.seg(spine, this.strap, 0.23, 0.05, 0.16, 0.12).rotation.z = 0.35;
    this.seg(spine, this.strap, 0.23, 0.05, 0.16, 0.3).rotation.z = -0.3;
    const chest = this.joint(spine, 0, 0.5);
    this.seg(chest, this.skin, 0.3, 0.3, 0.17);
    for (let i = 0; i < 4; i++) this.seg(chest, this.skin, 0.31, 0.012, 0.18, 0.04 + i * 0.06); // ribs
    this.seg(chest, this.strap, 0.33, 0.055, 0.2, 0.15).rotation.z = 0.5;
    this.seg(chest, this.strap, 0.06, 0.34, 0.19, -0.02).rotation.z = -0.4;
    const neck = this.joint(chest, 0, 0.3);
    this.seg(neck, this.skin, 0.1, 0.24, 0.1, 0, true);
    const head = this.joint(neck, 0, 0.22);
    // the head: a long hanging lump of raw flesh, thicker at the end, with folds
    this.blob(head, this.flesh, 0, 0.06, 0.1, 0.11, 0.1, 0.17);
    this.blob(head, this.flesh, 0, 0.0, 0.3, 0.14, 0.13, 0.2);
    this.blob(head, this.flesh, 0.04, -0.05, 0.45, 0.1, 0.11, 0.12);
    this.blob(head, this.flesh, -0.05, 0.05, 0.38, 0.08, 0.07, 0.1);
    this.blob(head, this.flesh, -0.02, -0.12, 0.52, 0.035, 0.12, 0.035); // a strand hanging off the end
    this.blob(head, this.strap, 0.06, 0.09, 0.2, 0.03, 0.03, 0.03); this.blob(head, this.strap, -0.08, 0.02, 0.33, 0.025, 0.025, 0.025); // dark sores
    this.seg(head, this.strap, 0.26, 0.04, 0.04, 0.01).position.z = 0.22;
    const arms = [-1, 1].map((s) => this.limb(chest, s * 0.19, 0.27, 0.55, 0.55, 0.06, true, s < 0 ? 'armL' : 'armR'));
    const legs = [-1, 1].map((s) => this.limb(hips, s * 0.1, 0, L1, L2, 0.075, false, s < 0 ? 'legL' : 'legR'));
    this.group.add(root);
    const start = targetPose(e.state, e.t), sp = {} as Springs;
    for (const k of KEYS) sp[k] = { x: start[k], v: 0 };
    const z = (): Spring => ({ x: 0, v: 0 });
    return { root, body, hips, spine, chest, neck, head, arms, legs, seed: e.id * 3.1 + 1, t: e.id * 3.1, sp, yaw: { x: e.yaw, v: 0 }, vx: z(), vz: z(), walk: z(), swing: [z(), z()], jig: z(),
      phase: 0, lx: NaN, lz: NaN, lastVz: 0, acc: z(), jerkIn: 1, state: null, stateT: 0, lastEt: 0 };
  }

  update(dt: number, viewer: { x: number; y: number; z: number }) {
    if (dt <= 0) return;
    this.list.forEach((e, i) => {
      const v = this.views[i];
      v.root.visible = Math.abs(e.y - viewer.y) < 2.6 && Math.hypot(e.x - viewer.x, e.z - viewer.z) < 22;
      if (!v.root.visible) { v.lx = NaN; return; }
      this.animate(v, e, dt);
    });
  }

  private animate(v: View, e: Twisted, dt: number) {
    v.t += dt;
    // where it is going, in its own frame (x to its left side… +x, z forward)
    const fresh = Number.isNaN(v.lx);
    const wx = fresh ? 0 : (e.x - v.lx) / dt, wz = fresh ? 0 : (e.z - v.lz) / dt;
    const moved = fresh ? 0 : Math.hypot(e.x - v.lx, e.z - v.lz);
    v.lx = e.x; v.lz = e.z;
    if (fresh) { // back in view (or first frame): start in the pose of what it is doing now, at rest
      v.yaw.x = e.yaw; v.yaw.v = 0; v.state = e.state; v.stateT = e.t;
      const tp = targetPose(e.state, e.t);
      for (const key of KEYS) { v.sp[key].x = tp[key]; v.sp[key].v = 0; }
      for (const s of [v.vx, v.vz, v.walk, v.acc, v.jig, ...v.swing]) { s.x = 0; s.v = 0; }
      v.lastVz = 0;
    }
    springTo(v.yaw, v.yaw.x + wrapAngle(e.yaw - v.yaw.x), dt, e.state === 'lunge' || e.state === 'windup' ? 160 : 70, 0.9);
    const sy = Math.sin(v.yaw.x), cy = Math.cos(v.yaw.x);
    springTo(v.vz, wx * sy + wz * cy, dt, 60, 1); springTo(v.vx, wx * cy - wz * sy, dt, 60, 1);
    const speed = Math.hypot(v.vx.x, v.vz.x);
    springTo(v.walk, clamp(speed * 2.5, 0, 1), dt, 60, 1);
    springTo(v.acc, clamp((v.vz.x - v.lastVz) / dt, -12, 12), dt, 40, 1); v.lastVz = v.vz.x;
    // step cycle advances with the distance walked, so the planted foot never slides
    v.phase += moved / cycleLen(speed, v.vx.x);

    // pose springs towards the state's pose (or its scripted move)
    if (v.state !== e.state) { v.state = e.state; v.stateT = e.t; }
    else if (e.t + 0.01 < v.lastEt) { v.stateT = e.t; if (e.state === 'recoil') { v.sp.spine.v -= 5; v.sp.chest.v -= 4; v.sp.neck.v += 4; } } // same state again (shot again while recoiling): flinch anew
    else v.stateT = Math.max(v.stateT + dt, e.t);
    v.lastEt = e.t;
    const [k, zeta] = SPRING[e.state] ?? [70, 0.85], tgt = targetPose(e.state, v.stateT), sp = v.sp;
    for (const key of KEYS) springTo(sp[key], tgt[key], dt, k, zeta);
    // sudden jerks: kicks to a joint's velocity that the spring then catches
    const tw = clamp(sp.twitch.x, 0, 1);
    v.jerkIn -= dt * (0.4 + tw * 2.2);
    if (v.jerkIn <= 0) {
      v.jerkIn = 1 + Math.random();
      const key = JERK_KEYS[Math.floor(Math.random() * JERK_KEYS.length)];
      sp[key].v += (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2.5) * (0.3 + tw);
    }
    this.apply(v, e, dt, speed);
  }

  private apply(v: View, e: Twisted, dt: number, speed: number) {
    const p = {} as Pose;
    for (const key of KEYS) p[key] = v.sp[key].x;
    const t = v.t, tw = clamp(p.twitch, 0, 1), w = v.walk.x, TAU = Math.PI * 2;
    // slow tremor: smooth noise, never high-frequency shaking
    const n = (k: number, f = 0.8) => smoothNoise(t * f + k * 17.3, v.seed + k) * (0.04 + tw * 0.22);
    const ph = v.phase * TAU;
    v.root.position.set(e.x, e.y, e.z); v.root.rotation.y = v.yaw.x;

    // lying: tip the whole body over at the feet, onto its side (+) or its back (-)
    const lie = clamp(p.lie, -1.05, 1.05), side = Math.max(0, lie), back = Math.max(0, -lie), flat = Math.min(1, Math.abs(lie));
    v.body.rotation.set(-back * Math.PI / 2, 0, -side * Math.PI / 2);
    v.body.position.set(-side * 0.85, side * 0.2 + back * 0.1, back * 0.9);
    const breathe = Math.sin(t * 1.5) * 0.025 * (0.3 + flat);
    // hips drop at each footfall (two per cycle) and sway over the standing leg; it lurches on the bad right leg
    const bob = w * 0.045 * (1 + Math.cos(2 * ph)) / 2 + w * 0.02 * (1 + Math.sin(ph)) / 2; // lowest at each footfall (ph = 0, π)
    const standY = p.hip - bob;
    const hipY = standY + (0.98 - standY) * (flat * flat * (3 - 2 * flat));
    const sway = w * 0.035 * Math.sin(ph);
    v.hips.position.set(sway, hipY, 0);
    // flesh head lags behind the bob and the surges, then wobbles back
    springTo(v.jig, -bob * 3 - v.acc.x * 0.03, dt, 70, 0.28);

    const turn = clamp(-v.yaw.v * clamp(speed, 0, 4) * 0.05, -0.3, 0.3), lean = clamp(v.acc.x * 0.03, -0.25, 0.25) + clamp(speed, 0, 4) * 0.04;
    v.spine.rotation.set(p.spine + lean + breathe + n(1), w * 0.12 * Math.sin(ph) + n(2), turn + w * 0.06 * Math.sin(ph) + n(3) * 0.5);
    v.chest.rotation.set(p.chest + breathe * 0.6 + n(4), -w * 0.18 * Math.sin(ph) + n(5), n(6) * 0.6);
    v.neck.rotation.set(p.neck + n(7, 0.6) * 1.5 - lean * 0.6, n(8, 0.5) * 1.5, n(9, 0.4));
    v.head.rotation.set(p.head + v.jig.x + n(10, 0.5) * 1.2, n(11, 0.4), Math.sin(t * 0.9 + v.seed) * 0.08 * (1 - flat));

    // arms: base pose + a pendulum swing against the legs, the elbow trailing behind
    v.arms.forEach((a, k) => {
      const sd = k ? 1 : -1, legPh = ph + (k ? 0 : Math.PI);
      // the swing follows the step directly (trailing it a little); the spring only adds a loose overshoot when it speeds up or stops
      springTo(v.swing[k], -v.acc.x * 0.04, dt, 30, 0.3);
      const sw = -w * 0.55 * Math.sin(legPh - 0.35) + v.swing[k].x;
      a.a.rotation.set(Math.PI - p.sh - sw + n(12 + k), 0, sd * (p.spread + Math.abs(turn) * 0.5) + n(14 + k) * 0.6);
      a.b.rotation.set(-p.elbow - w * (0.2 + 0.15 * (1 + Math.cos(legPh - 0.9))) + n(16 + k), 0, 0);
      a.c.rotation.set(-0.2 + n(18 + k) * 0.8, 0, 0);
      a.fingers.forEach((f, j) => { f.rotation.x = 0.3 + p.curl + smoothNoise(t * 1.3 + j * 5.1 + k * 11, v.seed + 40) * (0.06 + tw * 0.3); });
    });

    // legs: feet planted by IK (stepping along the walk direction), or plain angles while lying / in the air
    const dir = Math.hypot(v.vx.x, v.vz.x) > 1e-3 ? [v.vx.x / speed, v.vz.x / speed] : [0, 1];
    const S = STANCE * cycleLen(speed, v.vx.x) * w;
    v.legs.forEach((l, k) => {
      const sd = k ? 1 : -1, u = frac(v.phase + (k ? 0 : 0.5));
      const [along, lift] = footCycle(u, S, (k ? 0.07 : 0.15) * w); // the right leg barely leaves the floor: it drags; stopped, both feet down
      const fx = sd * (p.width - 0.1) - sway + dir[0] * along, fz = p.footZ + dir[1] * along;
      const [hf, bend, roll] = legIK(fx, -(hipY) + lift, fz);
      const ik = clamp(p.ik, 0, 1) * (1 - flat);
      const hipF = hf * ik + p.hipF * (1 - ik), knee = bend * ik + p.knee * (1 - ik), rl = roll * ik + sd * 0.06 * (1 - ik);
      l.a.rotation.set(Math.PI - hipF, 0, rl);
      l.b.rotation.set(knee, 0, 0);
      l.c.rotation.set((hipF - knee) * ik, 0, 0); // keep the foot flat on the floor
    });
  }
  dispose() { this.box.dispose(); this.ball.dispose(); this.cyl.dispose(); this.skin.dispose(); this.flesh.dispose(); this.strap.dispose(); }
}
