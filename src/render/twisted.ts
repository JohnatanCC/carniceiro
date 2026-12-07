import * as THREE from 'three';
import type { Twisted, TState, TKind } from '../sim/twisted';
import { springTo, smoothNoise, track, wrapAngle, type Spring } from './anim';
import raw from '../assets/modelos/retorcido.bbmodel?raw';
import rawLamina from '../assets/modelos/lamina-mortal.bbmodel?raw';
import { lerBB, buildBB, bbTexture, type BBModel, type BBMesh } from './bbmodel';
import { ossosFaltando, ossosGirados, PREFIXO_DEDO } from './retorcido/ossos';

/**
 * O Retorcido: a thin naked body bent forward, limbs too long, the trunk bound with dark straps, and instead of a
 * head a scythe blade growing out of the neck (the body is a Blockbench model: retorcido.bbmodel).
 *
 * Animation: every pose value is a damped spring (no snaps, follow-through on violent moves); the legs
 * step with two-bone IK and feet that stay planted for the distance actually walked (no sliding); arms
 * swing like pendulums; the blade lags a little behind the body; small smooth tremors and sudden jerks on top.
 */
export interface Pose {
  /** 0 standing, 1 lying curled on its side, -1 lying on its back */
  lie: number;
  /** hip height (m) while standing */
  hip: number;
  /** forward bends (the blade points forward of the head: neck + head lift it or drop it) */
  spine: number; chest: number; neck: number; head: number;
  /** the upper body rolled about the spine (+ swings the blade to his left): the reap */
  twist: number;
  /** shoulder swing forward of plumb (standing, the arms hang plumb however far the trunk bends), spread outward, elbow bend, finger curl into a claw: the palm faces back, or down when the arm reaches out (walking adds the swing) */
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
const P = (o: Partial<Pose>): Pose => ({ lie: 0, hip: 0.86, spine: 0.55, chest: 0.35, neck: -0.1, head: -0.15, twist: 0, sh: 0.3, spread: 0.15, elbow: 0.4, curl: 0.35, hipF: 0.15, knee: 0.3, ik: 1, footZ: 0.05, width: 0.13, twitch: 0, ...o });
export const POSES: Record<TState, Pose> = {
  asleep: P({ lie: 1, spine: 0.4, chest: 0.4, neck: 0.3, head: 0.2, sh: 1.4, spread: 0.5, elbow: 1.6, curl: 0.9, hipF: 1.2, knee: 1.9, ik: 0, twitch: 0.08 }),
  waking: P({ hip: 0.7, spine: 1.0, chest: 0.5, neck: -0.4, head: -0.3, sh: 0.5, spread: 0.6, elbow: 0.3, twitch: 0.6 }),
  rising: P({ hip: 0.75, spine: 0.95, chest: 0.5, neck: -0.4, head: -0.3, sh: 0.4, spread: 0.5, elbow: 0.4, twitch: 0.5 }),
  chase: P({ hip: 0.84, spine: 0.75, chest: 0.45, neck: -0.2, head: -0.25, sh: 0.35, spread: 0.22, elbow: 0.5, curl: 0.5, twitch: 0.18 }),
  home: P({ hip: 0.88, spine: 0.6, chest: 0.35, sh: 0.25, elbow: 0.3, curl: 0.3, twitch: 0.08 }),
  recoil: P({ hip: 0.82, spine: -0.15, chest: -0.25, neck: -0.5, head: -0.5, sh: 0.2, spread: 0.9, elbow: 1.2, curl: 0.1, footZ: -0.1, twitch: 0.6 }),
  dodge: P({ hip: 0.68, spine: 0.85, chest: 0.4, neck: -0.3, head: -0.3, sh: 0.2, spread: 1.0, elbow: 0.9, curl: 0.7, width: 0.22, twitch: 0.4 }),
  windup: P({ hip: 0.6, spine: 1.15, chest: 0.5, neck: -0.9, head: -0.6, sh: -0.6, spread: 0.7, elbow: 0.4, curl: 0.95, footZ: -0.05, width: 0.2, twitch: 0.3 }),
  lunge: P({ hip: 0.8, spine: 1.35, chest: 0.2, neck: -0.5, head: -0.4, sh: 1.35, spread: 0.25, elbow: 0.05, curl: -0.2, hipF: -0.5, knee: 0.4, ik: 0, twitch: 0.1 }),
  recover: P({ hip: 0.82, spine: 0.9, chest: 0.5, neck: 0.1, head: 0.1, sh: 0.3, spread: 0.3, elbow: 0.6, curl: 0.4, twitch: 0.35 }),
  down: P({ lie: -1, spine: 0.05, chest: 0.05, neck: -0.55, head: -0.55, sh: 0.06, spread: 0.75, elbow: 0.22, curl: -0.1, hipF: 0.1, knee: 0.4, ik: 0 }),   // on his back, the arms thrown open on the floor beside him; the blade lies back past the neck, low over the floor
  // the reap ends bent over the cut, the blade swung through to his left
  ceifar: P({ hip: 0.66, spine: 1.25, chest: 0.5, neck: 0.35, head: 0.4, twist: 0.7, sh: 0.4, spread: 0.35, elbow: 0.5, curl: 0.6, width: 0.2, twitch: 0.25 }),
  // running away: bent low, the arms trailing behind
  flee: P({ hip: 0.8, spine: 1.0, chest: 0.4, neck: -0.35, head: -0.3, sh: -0.35, spread: 0.45, elbow: 0.5, curl: 0.2, twitch: 0.5 }),
  // mending: curled on its side like a sleeper, quite still
  rest: P({ lie: 1, spine: 0.4, chest: 0.4, neck: 0.3, head: 0.2, sh: 1.4, spread: 0.5, elbow: 1.6, curl: 0.9, hipF: 1.2, knee: 1.9, ik: 0, twitch: 0.03 }),
};
/** Scripted moves keyed by seconds in the state: waking up curled on its side, falling, getting up off its back. */
export const TRACKS: Partial<Record<TState, [number, Partial<Pose>][]>> = {
  waking: [[0, POSES.asleep], [0.18, { ...POSES.asleep, spine: 0.1, chest: 0.0, sh: 0.6, elbow: 0.6, knee: 1.0, hipF: 0.5, twitch: 1 }],
    [0.5, { lie: 0.55, spine: 1.3, chest: 0.6, neck: -0.5, sh: 1.2, spread: 0.4, elbow: 0.2, curl: 0.8, hipF: 1.4, knee: 2.0, ik: 0, twitch: 0.7 }],
    [0.85, { lie: 0, hip: 0.66, spine: 1.15, ik: 0.7, sh: 0.6, twitch: 0.6 }], [1.0, { ik: 1 }]],
  down: [[0, { lie: 0, hip: 0.5, spine: 0.9, chest: 0.4, neck: -0.5, head: -0.4, sh: -0.4, spread: 0.9, elbow: 0.9, curl: 0.1, ik: 1, twitch: 0.5 }],
    [0.28, { lie: -0.45, hip: 0.4, spine: 0.4, sh: 0.9, spread: 1.1, elbow: 0.5, hipF: 0.9, knee: 1.5, ik: 0, twitch: 0.3 }], [0.6, POSES.down]],
  // the reap: he rears up with the blade swung back to his right, holds it, then whips it down and across
  ceifar: [[0, { hip: 0.8, spine: 0.45, chest: 0.1, neck: -0.5, head: -0.4, twist: -1.15, sh: -0.5, spread: 0.8, elbow: 0.7, curl: 0.8, twitch: 0.3 }], [0.27, {}],
    [0.37, { hip: 0.68, spine: 1.2, chest: 0.5, neck: 0.25, head: 0.35, twist: 0.9, sh: 0.6, spread: 0.4 }], [0.6, {}]],
  // lying down to mend: she sinks to her knees and tips onto her side
  rest: [[0, { lie: 0, hip: 0.5, spine: 1.2, chest: 0.5, sh: 0.3, spread: 0.4, elbow: 0.6, ik: 1, twitch: 0.4 }], [0.4, { lie: 0.55, hip: 0.4, hipF: 1.2, knee: 1.9, ik: 0 }], [0.85, POSES.rest]],
  rising: [[0, POSES.down], [0.55, { lie: -0.7, spine: 1.3, chest: 0.7, neck: -0.6, head: -0.6, sh: 1.2, spread: 0.4, elbow: 0.5, hipF: 1.5, knee: 2.2, ik: 0, twitch: 0.4 }],
    [1.05, { lie: -0.22, hip: 0.5, spine: 1.5, chest: 0.6, sh: 1.0, spread: 0.3, elbow: 0.2, hipF: 1.6, knee: 2.3, ik: 0, twitch: 0.5 }], [1.5, { ik: 1 }]],
};
/** Spring stiffness and damping per state: violent moves are stiffer, a hit whiplashes, a fall bounces a little. */
const SPRING: Partial<Record<TState, [number, number]>> = {
  asleep: [30, 1], rest: [60, 0.9], flee: [110, 0.8], lunge: [130, 0.7], windup: [120, 0.8], recoil: [200, 0.5], down: [140, 0.55], waking: [110, 0.85], rising: [110, 0.85], dodge: [110, 0.75], chase: [80, 0.85], ceifar: [260, 0.65],
};
const KEYS = Object.keys(POSES.chase) as (keyof Pose)[];

export function blendPose(cur: Pose, to: Pose, k: number): Pose {
  const out = { ...cur };
  for (const key of KEYS) out[key] = cur[key] + (to[key] - cur[key]) * k;
  return out;
}
/** Pose the body heads for at `t` s into `state`. */
/**
 * A Lâmina Mortal holds her arms as weapons: the elbows bent so the blades point forward and clear the floor, thrust
 * straight out in the lunge, and her reap is both blades raised high and brought down across each other.
 */
const LAMINA_OVER: Partial<Record<TState, Partial<Pose>>> = {
  waking: { elbow: 0.9 }, rising: { elbow: 0.9 }, chase: { sh: 0.45, elbow: 1.0, spread: 0.3 }, home: { sh: 0.3, elbow: 0.8 }, recoil: { elbow: 1.5 }, dodge: { sh: 0.3, elbow: 1.35, spread: 0.85 },
  windup: { sh: -0.1, elbow: 1.9, spread: 0.9 }, lunge: { sh: 1.5, elbow: 0.08, spread: 0.12 }, recover: { sh: 0.35, elbow: 1.05 }, flee: { sh: -0.05, elbow: 1.4, spread: 0.6 },
  ceifar: { twist: 0, neck: -0.2, head: -0.2, sh: 1.0, spread: -0.2, elbow: 0.55 },
};
export const POSES_LAMINA = Object.fromEntries((Object.keys(POSES) as TState[]).map((s) => [s, { ...POSES[s], ...LAMINA_OVER[s] }])) as Record<TState, Pose>;
const TRACKS_LAMINA: typeof TRACKS = { ...TRACKS,
  ceifar: [[0, { hip: 0.8, spine: 0.5, chest: 0.1, neck: -0.3, head: -0.3, twist: 0, sh: 2.3, spread: 0.9, elbow: 0.9, twitch: 0.3 }], [0.27, {}],
    [0.37, { hip: 0.68, spine: 1.1, chest: 0.45, sh: 1.1, spread: -0.25, elbow: 0.5 }], [0.6, {}]],
};
type Keys = Partial<Record<TState, Record<keyof Pose, [number, number][]>>>;
/** Per-value keyframes of each scripted move, built once: a value missing from a key holds the one before; the last key ends on the state's pose. */
function trackKeys(poses: Record<TState, Pose>, tracks: typeof TRACKS): Keys {
  const out: Keys = {};
  for (const [state, keys] of Object.entries(tracks) as [TState, [number, Partial<Pose>][]][]) {
    const base = poses[state], per = {} as Record<keyof Pose, [number, number][]>;
    for (const key of KEYS) {
      let last = base[key];
      per[key] = keys.map(([time, p], i): [number, number] => { last = p[key] ?? (i === keys.length - 1 ? base[key] : last); return [time, last]; });
    }
    out[state] = per;
  }
  return out;
}
const SETS: Record<TKind, { poses: Record<TState, Pose>; keys: Keys }> = {
  retorcido: { poses: POSES, keys: trackKeys(POSES, TRACKS) }, lamina: { poses: POSES_LAMINA, keys: trackKeys(POSES_LAMINA, TRACKS_LAMINA) },
};
const _scripted = { ...POSES.chase };
/** Pose the body heads for at `t` s into `state` (read it before the next call: scripted poses share one object). */
export function targetPose(state: TState, t: number, kind: TKind = 'retorcido'): Pose {
  const per = SETS[kind].keys[state];
  if (!per) return SETS[kind].poses[state];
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
/** a joint of the animation and the bone of the model that follows it; cp/cj: the parent joint / this joint hangs flipped (a limb) */
interface Link { j: THREE.Object3D; b: THREE.Bone; rest: THREE.Quaternion; cp: boolean; cj: boolean }
interface View {
  root: THREE.Group; body: THREE.Group; hips: THREE.Object3D; spine: THREE.Object3D; chest: THREE.Object3D; neck: THREE.Object3D; head: THREE.Object3D;
  arms: Limb[]; legs: Limb[]; seed: number; t: number;
  /** the model: one skinned mesh, its bones driven by the joints above */
  bb: BBMesh; links: Link[]; rootBone: THREE.Bone | undefined;
  /** pose springs, root yaw, smoothed local velocity (side, forward), moving weight, arm pendulums, head wobble */
  sp: Springs; yaw: Spring; vx: Spring; vz: Spring; walk: Spring; swing: Spring[]; jig: Spring;
  phase: number; lx: number; lz: number; lastVz: number; acc: Spring; jerkIn: number; state: TState | null;
  /** seconds in the current state, by the view's own clock (kept in step with the sim's) */
  stateT: number;
  /** the sim's state clock last frame: if it goes back, the state started again */
  lastEt: number;
}
const JERK_KEYS: (keyof Pose)[] = ['neck', 'head', 'sh', 'spread', 'chest', 'elbow', 'curl'];

/** each kind's model is read once; its texture is shared by every one of that kind */
const FILES: Record<TKind, { raw: string; file: string }> = { retorcido: { raw, file: 'retorcido.bbmodel' }, lamina: { raw: rawLamina, file: 'lamina-mortal.bbmodel' } };
const MODELS: Partial<Record<TKind, BBModel>> = {}, TEXS: Partial<Record<TKind, THREE.Texture>> = {};
function model(kind: TKind): BBModel {
  let m = MODELS[kind];
  if (!m) {
    const { raw: text, file } = FILES[kind], lido = lerBB(text); m = MODELS[kind] = lido.model;
    // a file the game cannot read must not take the match down with it: those of this kind are then invisible
    if (lido.erro) { console.error(`${lido.erro} — ${file} não foi lido; esse monstro fica invisível até o arquivo ser corrigido`); return m; }
    const missing = ossosFaltando(m.bones.map((b) => b.name));
    if (missing.length) console.error(`modelo: faltam os ossos ${missing.join(', ')} em ${file} (foram renomeados ou apagados no Blockbench?)`);
    const turned = ossosGirados(m.bones);
    if (turned.length) console.error(`modelo: os grupos ${turned.join(', ')} de ${file} estão girados; o jogo espera esses grupos sem rotação (gire os cubos dentro deles), senão braços e pernas saem do lugar`);
  }
  return m;
}
function texture(kind: TKind, m: BBModel): THREE.Texture {
  return TEXS[kind] ??= typeof document === 'undefined' || !m.textures[0]?.source ? new THREE.Texture() : bbTexture(m.textures[0].source);
}
// Blockbench's front is −z and the game's is +z; a limb's joints hang flipped (their +y points down the limb)
const FRONT = new THREE.Quaternion(0, 1, 0, 0), FLIP = new THREE.Quaternion(1, 0, 0, 0), _q = new THREE.Quaternion();

/**
 * The Retorcidos, each one its kind's Blockbench model (retorcido.bbmodel, or lamina-mortal.bbmodel for a Lâmina Mortal) as a single skinned mesh. The animation runs on a
 * skeleton of plain joints, as it always has; every frame each bone of the model takes its joint's rotation. The joints
 * sit where the file puts the bones' pivots, so a pivot moved in Blockbench moves in the game (the leg IK still
 * assumes a 0.5 m thigh and a 0.48 m shin).
 */
export class TwistedView {
  readonly group = new THREE.Group();
  private views: View[] = [];
  /** the model and the material of each kind in the list (one material a kind) */
  private looks: Partial<Record<TKind, { model: BBModel; material: THREE.MeshLambertMaterial }>> = {};

  /** `from`: another model in place of the game's files (tests) */
  constructor(private list: Twisted[], private from?: BBModel) {
    for (const e of list) this.views.push(this.build(e));
  }
  private look(kind: TKind) {
    return this.looks[kind] ??= (() => { const m = this.from ?? model(kind); return { model: m, material: new THREE.MeshLambertMaterial({ map: texture(kind, m), emissive: 0x0a0807 }) }; })();
  }
  private joint(parent: THREE.Object3D, name: string, x: number, y: number, z = 0) { const j = new THREE.Object3D(); j.name = name; j.position.set(x, y, z); parent.add(j); return j; }
  /** Two-part limb (upper and lower) of the given lengths, then a hand with fingers or a foot: joints only. */
  private limb(parent: THREE.Object3D, x: number, y: number, l1: number, l2: number, hand: boolean, name: string): Limb {
    const a = this.joint(parent, name, x, y); a.rotation.x = Math.PI; // hangs down
    if (!hand) a.rotation.order = 'ZXY'; // legs: the IK roll swings the whole leg sideways, in the hip's frame
    const b = this.joint(a, name + 'Mid', 0, l1), c = this.joint(b, name + 'End', 0, l2), fingers: THREE.Object3D[] = [];
    if (hand) [-0.035, -0.012, 0.012, 0.035].forEach((fx, k) => fingers.push(this.joint(c, `${name}Finger${k + 1}`, fx, 0.08)));
    return { a, b, c, fingers };
  }
  private build(e: Twisted): View {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const hips = this.joint(body, 'hips', 0, 0.98), spine = this.joint(hips, 'spine', 0, 0.04), chest = this.joint(spine, 'chest', 0, 0.5);
    const neck = this.joint(chest, 'neck', 0, 0.3), head = this.joint(neck, 'head', 0, 0.22);
    const arms = [-1, 1].map((s) => this.limb(chest, s * 0.19, 0.27, 0.55, 0.55, true, s < 0 ? 'armL' : 'armR'));
    const legs = [-1, 1].map((s) => this.limb(hips, s * 0.1, 0, L1, L2, false, s < 0 ? 'legL' : 'legR'));
    // the model, turned to face the game's front, and each joint tied to its bone
    const look = this.look(e.kind), bb = buildBB(look.model, look.material), front = new THREE.Group(); front.rotation.y = Math.PI; front.add(bb.mesh); body.add(front);
    const links: Link[] = [], tie = (j: THREE.Object3D, bone: string, cp: boolean, cj: boolean) => {
      const b = bb.bones.get(bone); if (!b) return;
      const rest = bb.rest.get(bone)!;
      // where the file puts the pivot, seen from the parent joint (the root's place is animated: see skin)
      if (j !== hips) j.position.set(-rest.p.x, cp ? -rest.p.y : rest.p.y, cp ? rest.p.z : -rest.p.z);
      links.push({ j, b, rest: rest.q, cp, cj });
    };
    tie(hips, 'quadril', false, false); tie(spine, 'coluna', false, false); tie(chest, 'peito', false, false); tie(neck, 'pescoco', false, false); tie(head, 'cabeca', false, false);
    [arms, legs].forEach((limbs, leg) => limbs.forEach((l, k) => {
      const s = k ? 'dir' : 'esq';   // the model's "esq" side is +x there, which is −x here
      tie(l.a, `${leg ? 'perna' : 'braco'}_${s}`, false, true); tie(l.b, `${leg ? 'canela' : 'antebraco'}_${s}`, true, true); tie(l.c, `${leg ? 'pe' : 'mao'}_${s}`, true, true);
      l.fingers.forEach((f, n) => tie(f, `${PREFIXO_DEDO}${s}_${n + 1}`, true, true));
    }));
    this.group.add(root);
    const start = targetPose(e.state, e.t, e.kind), sp = {} as Springs;
    for (const k of KEYS) sp[k] = { x: start[k], v: 0 };
    const z = (): Spring => ({ x: 0, v: 0 });
    return { root, body, hips, spine, chest, neck, head, arms, legs, bb, links, rootBone: bb.bones.get('quadril'), seed: e.id * 3.1 + 1, t: e.id * 3.1, sp, yaw: { x: e.yaw, v: 0 }, vx: z(), vz: z(), walk: z(), swing: [z(), z()], jig: z(),
      phase: 0, lx: NaN, lz: NaN, lastVz: 0, acc: z(), jerkIn: 1, state: null, stateT: 0, lastEt: 0 };
  }
  /** Every bone takes its joint's turn (rest pose × the joint's rotation, moved into the bone's frame); the root bone also its place. */
  private skin(v: View) {
    for (const l of v.links) {
      _q.copy(FRONT); if (l.cp) _q.multiply(FLIP);
      _q.multiply(l.j.quaternion); if (l.cj) _q.multiply(FLIP);
      l.b.quaternion.copy(l.rest).multiply(_q.multiply(FRONT));
    }
    v.rootBone?.position.set(-v.hips.position.x, v.hips.position.y, -v.hips.position.z);
  }
  /** World position of a bone of Retorcido `i` (the origin when the model lacks it). */
  bonePos(i: number, name: string, out: THREE.Vector3): THREE.Vector3 {
    const b = this.views[i]?.bb.bones.get(name); if (!b) return out.set(0, 0, 0);
    this.group.updateMatrixWorld(true); return out.setFromMatrixPosition(b.matrixWorld);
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
      const tp = targetPose(e.state, e.t, e.kind);
      for (const key of KEYS) { v.sp[key].x = tp[key]; v.sp[key].v = 0; }
      for (const s of [v.vx, v.vz, v.walk, v.acc, v.jig, ...v.swing]) { s.x = 0; s.v = 0; }
      v.lastVz = 0;
    }
    springTo(v.yaw, v.yaw.x + wrapAngle(e.yaw - v.yaw.x), dt, e.state === 'lunge' || e.state === 'windup' || e.state === 'ceifar' ? 160 : 70, 0.9);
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
    const [k, zeta] = SPRING[e.state] ?? [70, 0.85], tgt = targetPose(e.state, v.stateT, e.kind), sp = v.sp;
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
    this.skin(v);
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
    // the blade lags a little behind the bob and the surges, then settles
    springTo(v.jig, -bob * 1.2 - v.acc.x * 0.012, dt, 90, 0.45);

    const turn = clamp(-v.yaw.v * clamp(speed, 0, 4) * 0.05, -0.3, 0.3), lean = clamp(v.acc.x * 0.03, -0.25, 0.25) + clamp(speed, 0, 4) * 0.04;
    v.spine.rotation.set(p.spine + lean + breathe + n(1), p.twist * 0.6 + w * 0.12 * Math.sin(ph) + n(2), turn + w * 0.06 * Math.sin(ph) + n(3) * 0.5);
    v.chest.rotation.set(p.chest + breathe * 0.6 + n(4), p.twist * 0.6 - w * 0.18 * Math.sin(ph) + n(5), n(6) * 0.6);
    v.neck.rotation.set(p.neck + n(7, 0.6) - lean * 0.6, n(8, 0.5), n(9, 0.4) * 0.6);
    v.head.rotation.set(p.head + v.jig.x + n(10, 0.5) * 0.8, n(11, 0.4) * 0.6, Math.sin(t * 0.9 + v.seed) * 0.05 * (1 - flat));

    // arms: base pose + a pendulum swing against the legs, the elbow trailing behind. Limp arms hang plumb: standing,
    // the shoulders undo the forward bend of the trunk (lying down they keep to the body)
    const hang = (p.spine + lean + p.chest) * (1 - flat);
    v.arms.forEach((a, k) => {
      const sd = k ? 1 : -1, legPh = ph + (k ? 0 : Math.PI);
      // the swing follows the step directly (trailing it a little); the spring only adds a loose overshoot when it speeds up or stops
      springTo(v.swing[k], -v.acc.x * 0.04, dt, 30, 0.3);
      const sw = -w * 0.55 * Math.sin(legPh - 0.35) + v.swing[k].x;
      a.a.rotation.set(Math.PI - p.sh - hang - sw + n(12 + k), 0, -sd * (1 - 2 * side) * (p.spread + Math.abs(turn) * 0.5) + n(14 + k) * 0.6);   // −sd: outward, away from the body (curled on his side: folded in, off the floor)
      a.b.rotation.set(-p.elbow - w * (0.2 + 0.15 * (1 + Math.cos(legPh - 0.9))) + n(16 + k), 0, 0);
      a.c.rotation.set(0.12 + n(18 + k) * 0.8, 0, 0);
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
  dispose() { for (const v of this.views) { v.bb.mesh.geometry.dispose(); v.bb.mesh.skeleton.dispose(); } for (const l of Object.values(this.looks)) l.material.dispose(); }
}
