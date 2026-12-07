/**
 * Screen effects for the player's state, as numbers for the screen shader: blood at the edges and colour fringing
 * on a hit, a heartbeat that pulses the blood when hurt and speeds up with fear, a vignette that closes in and a
 * slight warp as the Carniceiro gets near, colour drained by wounds and death.
 */
export interface FxSignals {
  hp: number; maxHp: number; tension: number; dead: boolean; held: boolean;
  /** seconds into the Carniceiro's kill scene, when that is how the player died */
  kill?: number;
  /** extra darkness over everything, 0..1 (the Zelador's wire closing on the screen) */
  dim?: number;
}
/** the kill scene cuts to black here (s), over this long */
const KILL_CUT = 5.4, KILL_FADE = 0.2;
export interface FxValues {
  /** red at the edges, 0..1 */ blood: number;
  /** colour fringing (uv offset at the edge) */ aberration: number;
  /** dark edges, 0..1 */ vignette: number;
  /** 0 = full colour, 1 = grey */ desat: number;
  /** uv wobble amplitude */ warp: number;
  /** overall darkening, 0..1 */ dark: number;
  /** current heartbeat pulse, 0..1 */ beat: number;
}

const bump = (u: number, at: number, w: number) => Math.exp(-(((u - at) / w) ** 2));
/** One heartbeat over u in [0, 1): a strong beat and a weaker one right after (lub-dub). */
export function heartbeat(u: number): number {
  return Math.min(1, bump(u, 0.1, 0.06) + 0.7 * bump(u, 0.3, 0.07));
}

export class ScreenFx {
  readonly v: FxValues = { blood: 0, aberration: 0, vignette: 0.25, desat: 0, warp: 0, dark: 0, beat: 0 };
  private damage = 0; private ts = 0; private hs = 0; private low = 0; private phase = 0; private deathT = 0;

  hit() { this.damage = 1; }

  update(dt: number, s: FxSignals): FxValues {
    const k = Math.min(1, dt * 3), hurt = Math.max(0, 1 - s.hp / s.maxHp);
    this.damage = Math.max(0, this.damage - dt * 0.9);
    this.ts += (s.tension - this.ts) * k;
    this.hs += (hurt - this.hs) * k;
    this.low += ((s.hp <= 1 ? 1 : s.hp <= s.maxHp / 2 ? 0.6 : 0) - this.low) * k;
    this.deathT = s.dead ? this.deathT + dt : 0;
    const d = Math.min(1, this.deathT / 1.5), ts = this.ts;
    this.phase = (this.phase + (dt * (60 + ts * 70 + this.low * 20)) / 60) % 1;
    const beat = s.dead ? 0 : heartbeat(this.phase), v = this.v;
    v.beat = beat;
    v.blood = Math.min(1, this.damage * 0.85 + this.low * (0.2 + 0.3 * beat) + d * 0.5);
    v.aberration = this.damage * 0.012 + ts * ts * 0.004 + this.low * beat * 0.003;
    v.vignette = Math.min(1, 0.25 + ts * 0.45 + beat * ts * 0.04 + this.low * 0.1 + d * 0.3);
    v.desat = Math.max(this.hs * 0.35, d * 0.85);
    v.warp = (ts > 0.6 ? ((ts - 0.6) / 0.4) * 0.004 : 0) + (s.held ? 0.004 : 0);
    v.dark = d * 0.45;
    if (s.dead && s.kill !== undefined) {
      // the kill keeps its colour (the blood has to read): the edges close in, each stab flashes red, then black
      const close = Math.max(0, Math.min(1, s.kill / KILL_CUT));
      v.blood = Math.min(1, this.damage * 0.85 + close * 0.3); v.vignette = Math.min(1, 0.25 + close * 0.6);
      v.desat = close * 0.25; v.warp = 0.003; v.dark = Math.max(0, Math.min(1, (s.kill - KILL_CUT) / KILL_FADE));
    }
    if (s.dim) v.dark = Math.max(v.dark, Math.min(1, s.dim));
    return v;
  }
}
