import { track } from './anim';
import type { Rng } from '../sim/rng';

/** How far (rad) the door of the menu's far locker opens: a crack, never wide. */
export const TEASE_MAX = 0.8;
const CREAK: [number, number][] = [[0, 0], [0.5, 0.08], [0.9, 0.07], [2.4, 0.6], [3.2, TEASE_MAX]]; // a nudge, a pause, then a slow swing
const CREAK_T = 3.2, SHUT_T = 0.45;

export type TeasePhase = 'closed' | 'creak' | 'peek' | 'shut';

/**
 * The menu's far locker: now and then its door creaks open a crack, the Carniceiro is barely seen inside for a few
 * seconds, then the door is pulled shut. `door` is the door angle, `reveal` (0..1) how much of him shows.
 */
export class LockerTease {
  phase: TeasePhase = 'closed'; door = 0; reveal = 0;
  private t = 0; private wait: number; private hold = 4; private from = 0;

  constructor(private rnd: Rng) { this.wait = rnd.range(5, 8); }

  /** Open it now (debug / showcase). */
  peek() { if (this.phase === 'closed') this.wait = 0; }

  update(dt: number) {
    this.t += dt;
    switch (this.phase) {
      case 'closed':
        this.door = 0;
        if (this.t >= this.wait) this.go('creak');
        break;
      case 'creak':
        this.door = track(CREAK, this.t);
        if (this.t >= CREAK_T) { this.hold = this.rnd.range(3.5, 5); this.go('peek'); }
        break;
      case 'peek':
        this.door = TEASE_MAX - 0.02 * (1 - Math.cos(this.t * 1.3)); // the door breathes a little
        if (this.t >= this.hold) { this.from = this.door; this.go('shut'); }
        break;
      case 'shut': {
        const f = Math.min(1, this.t / SHUT_T);
        this.door = this.from * (1 - f * f * (3 - 2 * f));
        if (f >= 1) { this.door = 0; this.wait = this.rnd.range(14, 26); this.go('closed'); }
        break;
      }
    }
    const want = this.phase === 'peek' ? 1 : this.phase === 'creak' && this.door > 0.3 ? 0.25 : 0;
    this.reveal = want > this.reveal ? Math.min(want, this.reveal + dt * 1.2) : Math.max(want, this.reveal - dt * 6);
  }

  private go(p: TeasePhase) { this.phase = p; this.t = 0; }
}
