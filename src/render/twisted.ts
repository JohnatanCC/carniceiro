import * as THREE from 'three';
import type { Twisted, TState } from '../sim/twisted';

/**
 * O Retorcido, built from boxes and stretched spheres: a thin naked body bent forward, limbs too long,
 * and instead of a head a long lump of flesh hanging off the neck, the trunk bound with dark straps.
 */
export interface Pose {
  /** 0 standing, 1 lying curled on its side, -1 lying on its back */
  lie: number;
  /** hip height (m) */
  hip: number;
  spine: number; chest: number; neck: number; head: number;
  /** shoulder forward swing, shoulder spread, elbow bend (both arms the same; walking adds the swing) */
  sh: number; spread: number; elbow: number;
  hipF: number; knee: number;
  /** walk cycle amplitude and limb twitch amount */
  gait: number; twitch: number;
}
const P = (o: Partial<Pose>): Pose => ({ lie: 0, hip: 0.98, spine: 0.55, chest: 0.35, neck: 0.5, head: 0.6, sh: 0.3, spread: 0.15, elbow: 0.4, hipF: 0.15, knee: 0.3, gait: 0, twitch: 0, ...o });
export const POSES: Record<TState, Pose> = {
  asleep: P({ lie: 1, hip: 0.18, spine: 0.4, chest: 0.4, neck: 0.3, head: 0.2, sh: 1.4, spread: 0.5, elbow: 1.6, hipF: 1.2, knee: 1.9, twitch: 0.04 }),
  waking: P({ hip: 0.7, spine: 1.0, chest: 0.5, neck: 0.2, sh: 0.9, spread: 0.6, elbow: 0.3, hipF: 0.9, knee: 1.4, twitch: 0.5 }),
  rising: P({ hip: 0.7, spine: 1.0, chest: 0.5, neck: 0.2, sh: 0.9, spread: 0.6, elbow: 0.3, hipF: 0.9, knee: 1.4, twitch: 0.5 }),
  chase: P({ hip: 0.9, spine: 0.75, chest: 0.45, neck: 0.55, head: 0.7, sh: 0.5, spread: 0.2, elbow: 0.5, hipF: 0.35, knee: 0.55, gait: 1, twitch: 0.12 }),
  home: P({ hip: 0.95, spine: 0.6, chest: 0.35, sh: 0.25, elbow: 0.3, hipF: 0.2, knee: 0.35, gait: 0.6, twitch: 0.05 }),
  recoil: P({ hip: 0.92, spine: -0.15, chest: -0.25, neck: 0.9, head: 0.9, sh: -0.3, spread: 0.9, elbow: 1.2, hipF: -0.1, knee: 0.4, twitch: 0.6 }),
  dodge: P({ hip: 0.72, spine: 0.85, chest: 0.4, neck: 0.4, sh: 0.2, spread: 1.0, elbow: 0.9, hipF: 0.7, knee: 1.2, gait: 0.7, twitch: 0.35 }),
  windup: P({ hip: 0.6, spine: 1.15, chest: 0.5, neck: 0.1, head: 0.4, sh: -0.9, spread: 0.7, elbow: 0.4, hipF: 1.0, knee: 1.6, twitch: 0.25 }),
  lunge: P({ hip: 0.75, spine: 1.35, chest: 0.2, neck: -0.2, head: 0.2, sh: 2.3, spread: 0.25, elbow: 0.05, hipF: -0.4, knee: 0.3, twitch: 0.1 }),
  recover: P({ hip: 0.9, spine: 0.9, chest: 0.5, neck: 0.6, sh: 0.6, spread: 0.3, elbow: 0.6, hipF: 0.3, knee: 0.6, twitch: 0.3 }),
  down: P({ lie: -1, hip: 0.14, spine: 0.05, chest: 0.05, neck: 0.1, head: 0.2, sh: 2.4, spread: 1.0, elbow: 0.3, hipF: 0.1, knee: 0.4 }),
};
/** How fast the body moves into a pose (per s). */
const BLEND: Partial<Record<TState, number>> = { lunge: 14, windup: 9, recoil: 12, down: 5, waking: 2.2, rising: 2.2 };
const KEYS = Object.keys(POSES.chase) as (keyof Pose)[];

export function blendPose(cur: Pose, to: Pose, k: number): Pose {
  const out = { ...cur };
  for (const key of KEYS) out[key] = cur[key] + (to[key] - cur[key]) * k;
  return out;
}

interface Limb { a: THREE.Object3D; b: THREE.Object3D }
interface View {
  root: THREE.Group; body: THREE.Group; hips: THREE.Object3D; spine: THREE.Object3D; chest: THREE.Object3D; neck: THREE.Object3D; head: THREE.Object3D;
  arms: Limb[]; legs: Limb[]; pose: Pose; phase: number; lx: number; lz: number; seed: number; t: number;
}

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
    for (const e of list) this.views.push(this.build(e.id));
  }
  /** A box of size (w,len,d) hanging from `parent` along +Y. */
  private seg(parent: THREE.Object3D, mat: THREE.Material, w: number, len: number, d: number, y0 = 0, round = false) {
    const m = new THREE.Mesh(round ? this.cyl : this.box, mat); m.scale.set(w, len, d); m.position.y = y0 + len / 2; parent.add(m); return m;
  }
  private blob(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const m = new THREE.Mesh(this.ball, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
  }
  private joint(parent: THREE.Object3D, x: number, y: number, z = 0) { const j = new THREE.Object3D(); j.position.set(x, y, z); parent.add(j); return j; }
  /** Two-part limb (upper and lower) of the given lengths; returns its two joints. */
  private limb(parent: THREE.Object3D, x: number, y: number, l1: number, l2: number, w: number, hand: boolean): Limb {
    const a = this.joint(parent, x, y); a.rotation.x = Math.PI; // hangs down
    this.seg(a, this.skin, w * 1.6, l1, w * 1.5, 0, true);
    this.blob(a, this.skin, 0, l1, 0, w * 0.6, w * 0.6, w * 0.6); // knuckly joint
    const b = this.joint(a, 0, l1); this.seg(b, this.skin, w * 1.3, l2, w * 1.2, 0, true);
    if (hand) {
      const h = this.joint(b, 0, l2);
      for (const fx of [-0.03, -0.01, 0.01, 0.03]) { const f = this.joint(h, fx, 0); f.rotation.x = 0.3; this.seg(f, this.skin, 0.022, 0.2, 0.022, 0, true); }
    } else { const f = this.joint(b, 0, l2); this.seg(f, this.skin, w, 0.04, 0.2, 0).position.z = 0.06; }
    return { a, b };
  }
  private build(seed: number): View {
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
    const arms = [-1, 1].map((s) => this.limb(chest, s * 0.19, 0.27, 0.55, 0.55, 0.06, true));
    const legs = [-1, 1].map((s) => this.limb(hips, s * 0.1, 0, 0.5, 0.48, 0.075, false));
    this.group.add(root);
    return { root, body, hips, spine, chest, neck, head, arms, legs, pose: { ...POSES.asleep }, phase: 0, lx: NaN, lz: NaN, seed, t: seed * 3.1 };
  }

  update(dt: number, viewer: { x: number; y: number; z: number }) {
    this.list.forEach((e, i) => {
      const v = this.views[i];
      v.root.visible = Math.abs(e.y - viewer.y) < 2.6 && Math.hypot(e.x - viewer.x, e.z - viewer.z) < 32;
      if (!v.root.visible) { v.lx = NaN; return; }
      v.t += dt;
      const moved = Number.isNaN(v.lx) ? 0 : Math.hypot(e.x - v.lx, e.z - v.lz);
      v.lx = e.x; v.lz = e.z;
      v.phase += moved * 3.2;
      v.pose = blendPose(v.pose, POSES[e.state], Math.min(1, dt * (BLEND[e.state] ?? 6)));
      this.apply(v, e, dt);
    });
  }
  private apply(v: View, e: Twisted, _dt: number) {
    const p = v.pose, t = v.t, tw = p.twitch, j = (k: number) => (Math.sin(t * 23 + k * 7.1 + v.seed) * Math.sin(t * 9.3 + k * 3.3)) * tw;
    v.root.position.set(e.x, e.y, e.z); v.root.rotation.y = e.yaw;
    const breathe = e.state === 'asleep' ? Math.sin(t * 1.3) * 0.02 : 0;
    // lying: tip the whole body over at the feet, onto its side (+) or its back (-)
    const lie = p.lie, side = Math.max(0, lie), back = Math.max(0, -lie);
    v.body.rotation.set(-back * Math.PI / 2, 0, -side * Math.PI / 2);
    v.body.position.set(-side * 0.85, side * 0.2 + back * 0.1, back * 0.9);
    v.hips.position.y = Math.abs(lie) > 0.5 ? 0.98 : p.hip;
    const s = Math.sin(v.phase), c = Math.cos(v.phase), g = p.gait;
    v.hips.position.y += Math.abs(c) * 0.04 * g;
    v.spine.rotation.set(p.spine + breathe + j(1) * 0.3, s * 0.12 * g, j(2) * 0.2);
    v.chest.rotation.set(p.chest + j(3) * 0.3, s * 0.15 * g, j(4) * 0.3);
    v.neck.rotation.set(p.neck + j(5) * 0.6, j(6) * 0.5, j(7) * 0.4);
    v.head.rotation.set(p.head + Math.sin(t * 2.1 + v.seed) * 0.08 + j(8), j(9) * 0.6, Math.sin(t * 1.7) * 0.1 * (1 - Math.abs(lie)));
    v.arms.forEach((a, k) => {
      const side = k ? 1 : -1, swing = (k ? s : -s) * 0.7 * g;
      a.a.rotation.set(Math.PI - p.sh - swing + j(10 + k), 0, side * p.spread + j(12 + k) * 0.5);
      a.b.rotation.set(-p.elbow - Math.max(0, swing) * 0.5 + j(14 + k), 0, 0);
    });
    v.legs.forEach((l, k) => {
      const swing = (k ? -s : s) * 0.6 * g;
      l.a.rotation.set(Math.PI - p.hipF - swing + j(16 + k) * 0.3, 0, (k ? 1 : -1) * 0.06);
      l.b.rotation.set(p.knee + Math.max(0, -swing) * 0.8, 0, 0);
    });
  }
  dispose() { this.box.dispose(); this.ball.dispose(); this.cyl.dispose(); this.skin.dispose(); this.flesh.dispose(); this.strap.dispose(); }
}
