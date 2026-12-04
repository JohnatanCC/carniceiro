import type { FacePose } from './choreo';

const DEG = Math.PI / 180;
/** Seconds between head snaps for each rhythm. */
export const SNAP_INTERVAL: Record<FacePose['snapRate'], [number, number]> = { rare: [3, 8], normal: [1.5, 4], often: [0.6, 1.8], frantic: [0.15, 0.5] };
const SNAP_DUR = 1.5 / 60, SNAP_MIN = 20 * DEG, SNAP_MAX = 60 * DEG, SNAP_LIMIT = 70 * DEG, SNAP_DECAY = 0.3;
/** Max head turn toward the camera (rad). */
export const GAZE_LIMIT = 1.2;
const PITCH_LIMIT = 0.6, GAZE_SPEED = 4;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const toward = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Abrupt head jerks: lands on a new angle within 2 frames, then holds and slowly relaxes. */
export class Snapper {
  angle = 0; snaps = 0;
  private wait: number; private from = 0; private to = 0; private left = 0;
  constructor(private rnd: () => number) { this.wait = 0.5 + rnd() * 2; }
  update(dt: number, rate: FacePose['snapRate']) {
    this.wait -= dt;
    if (this.wait <= 0) { // at most one snap per call, however large dt is
      const [a, b] = SNAP_INTERVAL[rate], sign = this.rnd() < 0.5 ? -1 : 1, mag = SNAP_MIN + (SNAP_MAX - SNAP_MIN) * this.rnd();
      let to = this.angle + sign * mag;
      if (Math.abs(to) > SNAP_LIMIT) to = this.angle - sign * mag;
      this.from = this.angle; this.to = clamp(to, -SNAP_LIMIT, SNAP_LIMIT); this.left = SNAP_DUR; this.snaps++;
      this.wait = a + (b - a) * this.rnd();
    }
    if (this.left > 0) {
      if (dt >= this.left) { this.angle = this.to; this.left = 0; }
      else { this.left -= dt; this.angle = this.to + (this.from - this.to) * (this.left / SNAP_DUR); }
    } else this.angle = toward(this.angle, 0, SNAP_DECAY * dt);
  }
}

export type FacePhase = 'hidden' | 'emerge' | 'live' | 'sink';
const NEXT: Record<FacePhase, FacePhase> = { hidden: 'emerge', emerge: 'live', live: 'sink', sink: 'hidden' };
export interface FaceMorph { jawOpen: number; scream: number; eyesWide: number; sneer: number; stretch: number }

/** One face: surfaces from the mass, lives (gaze, whisper, snaps, screams) and sinks back. */
export class FaceCtl {
  phase: FacePhase = 'hidden'; depth = 0; yaw = 0; pitch = 0;
  morph: FaceMorph = { jawOpen: 0, scream: 0, eyesWide: 0, sneer: 0, stretch: 0 };
  readonly snap: Snapper; readonly gazeDelay: number;
  private t = 0; private phaseT = 0; private phaseDur = 1; private seed: number;
  private screamT = 0; private screamLevel = 0; private gaze: { t: number; yaw: number; pitch: number }[] = []; private seen = { yaw: 0, pitch: 0 };

  constructor(private rnd: () => number, gazeDelay?: number) {
    this.gazeDelay = gazeDelay ?? 0.3 + 1.2 * rnd();
    this.snap = new Snapper(rnd); this.seed = rnd() * 10;
    this.enter('hidden');
  }
  private enter(p: FacePhase, fast = false) {
    this.phase = p; this.phaseT = 0;
    this.phaseDur = p === 'hidden' ? 0.5 + 2.5 * this.rnd() : p === 'emerge' ? (fast ? 0.15 : 0.6) : p === 'live' ? 4 + 6 * this.rnd() : 0.8;
  }
  force(p: FacePhase) { this.enter(p); }
  /** Scream now: surfaces fast if hidden and stays out at least as long as the scream. */
  scream(dur = 1.1) {
    this.screamT = dur;
    if (this.phase === 'hidden' || this.phase === 'sink') this.enter('emerge', true);
    else if (this.phase === 'live') this.phaseDur = Math.max(this.phaseDur, this.phaseT + dur + 0.3);
  }
  update(dt: number, pose: FacePose, toCam: { yaw: number; pitch: number }) {
    this.t += dt; this.phaseT += dt;
    if (this.phaseT >= this.phaseDur) this.enter(NEXT[this.phase]);
    const k = clamp01(this.phaseT / this.phaseDur);
    this.depth = this.phase === 'hidden' ? 0 : this.phase === 'emerge' ? k : this.phase === 'live' ? 1 : 1 - k;

    // delayed gaze: use what the face "saw" gazeDelay seconds ago
    this.gaze.push({ t: this.t, yaw: toCam.yaw * pose.attention, pitch: toCam.pitch * pose.attention });
    while (this.gaze.length && this.gaze[0].t <= this.t - this.gazeDelay) this.seen = this.gaze.shift()!;
    const target = this.seen;
    this.yaw = toward(this.yaw, clamp(target.yaw, -GAZE_LIMIT, GAZE_LIMIT), GAZE_SPEED * dt);
    this.pitch = toward(this.pitch, clamp(target.pitch, -PITCH_LIMIT, PITCH_LIMIT), GAZE_SPEED * dt);
    this.snap.update(dt, pose.snapRate);

    this.screamT = Math.max(0, this.screamT - dt);
    this.screamLevel = this.screamT > 0 ? Math.min(1, this.screamLevel + 8 * dt) : Math.max(0, this.screamLevel - 3 * dt);
    const s = this.screamLevel, whisper = (0.5 + 0.5 * Math.sin(this.t * Math.PI * 18 + this.seed)) * 0.25 * pose.whisper;
    this.morph.scream = s;
    this.morph.jawOpen = clamp01(Math.max(pose.mouth * 0.6 + whisper, s));
    this.morph.eyesWide = clamp01(pose.attention * 0.6 + s * 0.4);
    this.morph.sneer = clamp01(0.35 * (0.5 + 0.5 * Math.sin(this.t * 0.7 + this.seed * 3)) * (1 - pose.slack));
    this.morph.stretch = clamp01(pose.slack * 0.8 + s * 0.2);
  }
}
