import type { Monster, MState } from '../../sim/monster';

/** The fields of the monster the view reads (the showcase passes a fake one). */
export type MonsterLike = Pick<Monster, 'x' | 'y' | 'z' | 'yaw' | 'state' | 't' | 'chasing' | 'lockerId'>;
export type ArmMode = 'hang' | 'grope' | 'reach' | 'crawl' | 'spread' | 'limp' | 'thrash' | 'slam' | 'ceiling' | 'closeup';
export interface BodyPose { amp: number; freq: number; speed: number; lean: number; stretchY: number; squash: number; pulse: number; convulse: number }
export interface FacePose { attention: number; snapRate: 'rare' | 'normal' | 'often' | 'frantic'; whisper: number; mouth: number; slack: number }
export interface Pose { body: BodyPose; face: FacePose; arms: ArmMode; visible: boolean }

const B = (lean: number, stretchY: number, squash: number, pulse: number, convulse: number, amp: number, freq = 1.6, speed = 0.6): BodyPose =>
  ({ amp, freq, speed, lean, stretchY, squash, pulse, convulse });
const F = (attention: number, snapRate: FacePose['snapRate'], whisper: number, mouth: number, slack: number): FacePose =>
  ({ attention, snapRate, whisper, mouth, slack });

const CALM: Pose = { body: B(0, 1, 1, 0.6, 0, 0.17), face: F(0.2, 'rare', 1, 0.05, 0), arms: 'grope', visible: true };
const CHASE: Pose = { body: B(0.55, 1, 1, 1.8, 0, 0.22, 2, 1.4), face: F(1, 'often', 0.3, 0.3, 0), arms: 'crawl', visible: true };
const HIDDEN: Pose = { ...CALM, arms: 'hang', visible: false };

const TABLE: Record<MState, Pose> = {
  patrol: { ...CALM, arms: 'hang' },
  wait: CALM,
  search: CALM,
  investigate: { body: B(0.25, 1, 1, 0.8, 0, 0.17), face: F(0.6, 'normal', 0.5, 0.1, 0), arms: 'reach', visible: true },
  chase: CHASE,
  windup: { body: B(-0.15, 1.15, 1.1, 2.2, 0, 0.26, 2.2, 1.8), face: F(1, 'often', 0, 0.8, 0), arms: 'spread', visible: true },
  recover: { body: B(0.3, 0.85, 1.05, 0.5, 0, 0.08), face: F(0.3, 'rare', 0.2, 0.2, 0.8), arms: 'limp', visible: true },
  stunned: { body: B(0.1, 0.8, 1.2, 1.0, 1, 0.22, 2.4, 2), face: F(0.4, 'frantic', 0, 0.5, 0.4), arms: 'thrash', visible: true },
  breaking: { body: B(0.45, 1, 1, 1.4, 0.2, 0.14, 2, 1.2), face: F(0.5, 'often', 0, 0.4, 0), arms: 'slam', visible: true },
  toLocker: { ...CALM, arms: 'hang' }, // he walks the corridor to the locker
  inLocker: HIDDEN,
  exitLocker: HIDDEN,
  ceiling: { body: B(0, 0.4, 1.5, 0.4, 0, 0.12, 1.4, 0.4), face: F(1, 'normal', 0, 0.5, 0.3), arms: 'ceiling', visible: true },
  dropping: { body: B(0.2, 1.4, 0.8, 2.0, 0.3, 0.2, 2.2, 1.8), face: F(1, 'frantic', 0, 1, 0), arms: 'spread', visible: true },
};

const clone = (p: Pose): Pose => ({ body: { ...p.body }, face: { ...p.face }, arms: p.arms, visible: p.visible });

/** Target pose for an AI state (calm states take the chase pose while he is chasing). */
export function poseFor(state: MState, chasing: boolean): Pose {
  if (chasing && (state === 'patrol' || state === 'wait' || state === 'search' || state === 'investigate')) return clone(CHASE);
  return clone(TABLE[state]);
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const body = { ...a.body }, face = { ...a.face };
  for (const key of Object.keys(body) as (keyof BodyPose)[]) body[key] = lerp(a.body[key], b.body[key], k);
  for (const key of ['attention', 'whisper', 'mouth', 'slack'] as const) face[key] = lerp(a.face[key], b.face[key], k);
  const late = k >= 0.5;
  face.snapRate = late ? b.face.snapRate : a.face.snapRate;
  return { body, face, arms: late ? b.arms : a.arms, visible: late ? b.visible : a.visible };
}

/** Seconds to blend into a state: the lunge windup is abrupt on purpose. */
export function transitionTime(to: MState): number {
  switch (to) {
    case 'windup': return 0;
    case 'dropping': case 'stunned': return 0.15;
    case 'chase': case 'breaking': return 0.35;
    case 'recover': return 0.3;
    default: return 0.4;
  }
}
