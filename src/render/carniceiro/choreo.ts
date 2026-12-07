import type { Monster, MState } from '../../sim/monster';

/**
 * What the Carniceiro's body does in each AI state: a table of pose targets. The numbers are offsets added to the
 * model's rest pose (rig.ts turns them into bone rotations through springs); the view blends between states.
 */
export type MonsterLike = Pick<Monster, 'x' | 'y' | 'z' | 'yaw' | 'state' | 't' | 'chasing' | 'lockerId'>;
export type MaosModo = 'pendurado' | 'tatear' | 'alcancar' | 'rastejar' | 'aberto' | 'caido' | 'debater' | 'golpear' | 'teto' | 'agarrar';
export interface Pose {
  visible: boolean;
  /** radians, added to rest: trunk pitch (+ forward), side bodies spread (+ outward) and reach (+ forward) */
  lean: number; spread: number; reach: number;
  /** metres the bodies rise (+) or sink into the goo */
  rise: number;
  /** tail: lateral wave amplitude (m) and coil 0..1 (1 = the trail pulled in under the body) */
  wave: number; coil: number;
  /** faces: 0..1 how hard they track the dreamer; jaw 0..1; neck snaps per second; tremor 0..1 */
  attention: number; jaw: number; snaps: number; tremor: number;
  /** goo shader */
  pulse: number; convulse: number;
  maos: MaosModo;
}
const NUM = ['lean', 'spread', 'reach', 'rise', 'wave', 'coil', 'attention', 'jaw', 'snaps', 'tremor', 'pulse', 'convulse'] as const;

// calm, he stands tall out of the goo, stooped forward, the arms hanging limp
const CALM: Pose = { visible: true, lean: 0.28, spread: 0, reach: 0, rise: 0.45, wave: 0.12, coil: 0, attention: 0.35, jaw: 0.05, snaps: 0.15, tremor: 0.5, pulse: 0.5, convulse: 0, maos: 'pendurado' };
// chasing, he stays up and throws the hands above the shoulders
const CHASE: Pose = { ...CALM, lean: 0.46, spread: 0.15, reach: 0.4, rise: 0.36, wave: 0.3, attention: 1, jaw: 0.35, snaps: 1.2, tremor: 0.3, pulse: 1.6, maos: 'rastejar' };
const TABLE: Record<MState, Pose> = {
  patrol: CALM,
  wait: CALM,
  search: CALM,
  investigate: { ...CALM, lean: 0.42, reach: 0.25, attention: 0.7, maos: 'alcancar' },
  chase: CHASE,
  // the lunge winds up: he rears back, the tail coils, arms and mouths open
  windup: { ...CALM, lean: -0.35, spread: 0.7, reach: -0.4, rise: 0.5, wave: 0, coil: 0.8, attention: 1, jaw: 0.8, snaps: 2, tremor: 0, pulse: 2.2, convulse: 0.3, maos: 'aberto' },
  recover: { ...CALM, lean: 0.55, spread: -0.1, reach: 0.1, rise: -0.3, wave: 0.05, attention: 0.2, jaw: 0.2, snaps: 0.1, tremor: 0.2, maos: 'caido' },
  stunned: { ...CALM, lean: 0.2, spread: 0.3, rise: -0.2, wave: 0.35, coil: 0.3, attention: 0.2, jaw: 0.5, snaps: 5, tremor: 1, pulse: 2.4, convulse: 1, maos: 'debater' },
  breaking: { ...CALM, lean: 0.5, spread: 0.2, reach: 0.3, wave: 0.08, attention: 0.4, jaw: 0.4, snaps: 1.5, tremor: 0.2, pulse: 2, convulse: 0.2, maos: 'golpear' },
  toLocker: CALM,   // he crawls the corridor to the locker
  inLocker: { ...CALM, visible: false },
  exitLocker: { ...CALM, lean: 0.5, reach: 0.9, rise: -0.5, wave: 0, coil: 1, attention: 1, jaw: 0.6, snaps: 1, maos: 'agarrar' },
  ceiling: { ...CALM, lean: 0.15, rise: 0, spread: 0.25, wave: 0, coil: 1, attention: 1, jaw: 0.5, snaps: 0.6, pulse: 1.4, maos: 'teto' },
  dropping: { ...CALM, lean: 0.1, rise: 0, spread: 0.8, reach: 0.2, wave: 0, coil: 1, attention: 1, jaw: 1, snaps: 4, tremor: 0, pulse: 2.2, convulse: 0.3, maos: 'aberto' },
};

/** Target pose for an AI state (calm states take the chase pose while he is chasing). */
export function poseFor(state: MState, chasing: boolean): Pose {
  if (chasing && (state === 'patrol' || state === 'wait' || state === 'search' || state === 'investigate')) return { ...CHASE };
  return { ...TABLE[state] };
}
/** Between two poses: numbers mix; what cannot mix (visible, hands) switches halfway. */
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return { ...a };
  if (k >= 1) return { ...b };
  const out = { ...(k < 0.5 ? a : b) };
  for (const n of NUM) out[n] = a[n] + (b[n] - a[n]) * k;
  return out;
}
/** Seconds to blend into a state: the lunge windup and the drop are abrupt on purpose. */
export function transitionTime(to: MState): number {
  if (to === 'windup') return 0.08;
  if (to === 'dropping') return 0.1;
  if (to === 'stunned' || to === 'chase' || to === 'exitLocker') return 0.15;
  if (to === 'recover' || to === 'breaking') return 0.25;
  return 0.4;
}
