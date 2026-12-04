/** Flashlight brightness (0..1): steady when alone; near the Carniceiro it stutters and drops out. */
export class Flicker {
  private out = 0; private v = 1;
  constructor(private rnd: () => number = Math.random) {}
  step(dt: number, tension: number): number {
    if (this.out > 0) { this.out -= dt; this.v = 0.05 + 0.25 * this.rnd(); }
    else {
      const danger = Math.max(0, (tension - 0.45) / 0.55); // starts when he is close
      if (this.rnd() < danger * danger * dt * 3) this.out = 0.05 + 0.25 * this.rnd();
      this.v = 0.94 + 0.06 * this.rnd() - danger * 0.15 * this.rnd();
    }
    return Math.max(0, Math.min(1, this.v));
  }
}
