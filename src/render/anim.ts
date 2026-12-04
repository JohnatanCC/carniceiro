/** Small animation tools: damped springs, smooth noise and keyframe tracks. */

export interface Spring { x: number; v: number }

/**
 * Moves a spring towards `target`. `k` is the stiffness (higher = faster), `zeta` the damping ratio:
 * 1 settles without overshoot, below 1 overshoots and wobbles (flesh, loose joints).
 * Long frames are split into small steps so it stays stable.
 */
export function springTo(s: Spring, target: number, dt: number, k: number, zeta: number) {
  const c = 2 * zeta * Math.sqrt(k), n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (k * (target - s.x) - c * s.v) * h;
    s.x += s.v * h;
  }
}

const hash = (i: number, seed: number) => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
/** Smooth 1D value noise in [-1, 1], one new value per unit of `t`. */
export function smoothNoise(t: number, seed: number): number {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u;
}

/** Value at time `t` of keyframes [time, value] (sorted), eased between keys, held past the ends. */
export function track(keys: [number, number][], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) { const [t0, v0] = keys[i - 1], f = (t - t0) / (t1 - t0), u = f * f * (3 - 2 * f); return v0 + (v1 - v0) * u; }
  }
  return keys[keys.length - 1][1];
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
