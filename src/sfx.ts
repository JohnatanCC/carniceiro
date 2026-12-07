/**
 * Sounds the game has no recording for, built sample by sample: the Carniceiro's gooey step and his kill (the fall,
 * the scissors, each stab). Pure functions of the sample rate and a random source, so they can be tested without
 * an AudioContext; audio.ts wraps the result in AudioBuffers. Every sound starts and ends in silence, peak 0.9.
 */
export type Rnd = () => number;
export type Sfx = (sr: number, rnd?: Rnd) => Float32Array;
const TAU = Math.PI * 2;

/** resonant band-pass (state variable): feed a sample, the centre in Hz and the damping (small = ringing) */
function band(sr: number) {
  let lo = 0, bp = 0;
  return (x: number, hz: number, damp: number) => {
    const f = 2 * Math.sin(Math.PI * Math.min(hz, sr / 6.5) / sr);
    lo += f * bp; bp += f * (x - lo - damp * bp);
    return bp;
  };
}
/** one-pole low-pass at `hz` */
function low(sr: number, hz: number) { const a = 1 - Math.exp(-TAU * hz / sr); let y = 0; return (x: number) => (y += (x - y) * a); }
/** soft-clips, brings the peak to 0.9 and fades the two ends (seconds) so nothing clicks */
function finish(d: Float32Array, sr: number, drive: number, fadeIn: number, fadeOut: number): Float32Array {
  let peak = 0;
  for (let i = 0; i < d.length; i++) { d[i] = Math.tanh(d[i] * drive); peak = Math.max(peak, Math.abs(d[i])); }
  const g = peak > 1e-6 ? 0.9 / peak : 0, a = Math.max(1, Math.floor(fadeIn * sr)), b = Math.max(1, Math.floor(fadeOut * sr));
  for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, i / a) * Math.min(1, (d.length - 1 - i) / b);
  return d;
}
/** a bubble popping: a short sine that slides up */
function pop(d: Float32Array, sr: number, at: number, secs: number, f0: number, f1: number, amp: number) {
  const s0 = Math.floor(at * sr), n = Math.floor(secs * sr); let ph = 0;
  for (let i = 0; i < n && s0 + i < d.length; i++) {
    const u = i / n; ph += TAU * (f0 + (f1 - f0) * u * u) / sr;
    d[s0 + i] += Math.sin(ph) * Math.sin(Math.PI * u) ** 2 * amp;
  }
}

/** The Carniceiro's step: flesh settling into goo. A dull wet squelch that opens and closes, a soft weight under it, a few bubbles. */
export const gosma: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * (0.42 + 0.1 * rnd())));
  const bp = band(sr), lp = low(sr, 900), lp2 = low(sr, 1300);
  const open = 0.07 + 0.05 * rnd(), top = 420 + 380 * rnd(), gurgle = 16 + 14 * rnd(), phase = rnd() * TAU, weight = 44 + 14 * rnd();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    const hz = 210 + top * Math.exp(-(((t - open) / 0.055) ** 2)) + 90 * Math.exp(-(((t - open - 0.16) / 0.05) ** 2));   // the mouth of the squelch opens, shuts, and sucks once more
    const env = Math.min(1, t / 0.025) * Math.exp(-t * 8.5) * (0.6 + 0.4 * Math.sin(TAU * gurgle * t + phase));
    ph += TAU * (weight + 26 * Math.exp(-t * 30)) / sr;
    d[i] = lp2(lp(bp(n, hz, 0.22) * env * 1.5 + Math.sin(ph) * Math.exp(-t * 15) * 0.55));
  }
  for (let k = 0, n = 2 + Math.floor(rnd() * 3); k < n; k++) pop(d, sr, 0.05 + 0.26 * rnd(), 0.025 + 0.03 * rnd(), 150 + 80 * rnd(), 380 + 320 * rnd(), 0.1 + 0.1 * rnd());
  return finish(d, sr, 1.3, 0.004, 0.04);
};

/** A body hitting the floor: a deep thud that drops in pitch, the slap of flesh, a smaller bounce, cloth settling. */
export const baque: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.95));
  const slapF = band(sr), bounceF = band(sr), rustle = low(sr, 500), dull = low(sr, 1600);
  const B = 0.17 + 0.03 * rnd(), f = 32 + 6 * rnd();
  let ph = 0, ph2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1, tb = t - B;
    ph += TAU * (f + 58 * Math.exp(-t * 17)) / sr;
    const thud = Math.sin(ph) * Math.exp(-t * 6.5) * 1.1;
    const slap = slapF(n, 170, 0.9) * Math.exp(-t * 30) * 1.6;
    let bounce = 0;
    if (tb > 0) { ph2 += TAU * (44 + 30 * Math.exp(-tb * 20)) / sr; bounce = Math.sin(ph2) * Math.exp(-tb * 11) * 0.5 + bounceF(n, 230, 0.9) * Math.exp(-tb * 34) * 0.6; }
    const cloth = rustle(n) * Math.max(0, t - 0.05) * Math.exp(-t * 6) * 3 * (0.6 + 0.4 * Math.sin(TAU * 9 * t));
    d[i] = dull(thud + slap + bounce + cloth);
  }
  return finish(d, sr, 1.6, 0.002, 0.08);
};

/** Scissors snipping, faster towards the end: each cut is the blades sliding (a rising hiss) and meeting (a thin ringing clack and its rebound). */
export const tesoura: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.98));
  const PART = [1, 1.47, 2.09, 2.83], DECAY = [95, 120, 150, 190], AMP = [0.5, 0.36, 0.26, 0.16], SLIDE = 0.045;
  for (const at of [0.02, 0.2, 0.36, 0.5, 0.62, 0.72, 0.8]) {
    const s0 = Math.floor((at + 0.008 * rnd()) * sr), f0 = 2300 + 900 * rnd(), slide = band(sr), n = Math.floor(sr * 0.13), reb = 0.009 + 0.004 * rnd();
    for (let i = 0; i < n && s0 + i < d.length; i++) {
      const t = i / sr, noise = rnd() * 2 - 1, u = t / SLIDE, c = t - SLIDE, c2 = c - reb;
      let v = u < 1 ? slide(noise, 2400 + 3200 * u, 0.5) * u * u * 0.3 : 0;
      if (c >= 0) { if (c < 0.002) v += noise * (1 - c / 0.002) * 0.5; for (let k = 0; k < 4; k++) v += Math.sin(TAU * f0 * PART[k] * c) * Math.exp(-c * DECAY[k]) * AMP[k]; }
      if (c2 >= 0) for (let k = 0; k < 3; k++) v += Math.sin(TAU * f0 * 1.12 * PART[k] * c2) * Math.exp(-c2 * DECAY[k] * 1.5) * AMP[k] * 0.45;
      d[s0 + i] += v;
    }
  }
  return finish(d, sr, 1.1, 0.002, 0.02);
};

/** A stab: the dry hit, the blow landing in flesh (a wet squelch that closes), a low thud, a drip. */
export const golpe: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.44));
  const flesh = band(sr), dull = low(sr, 2600), f = 80 + 30 * rnd(), wob = 14 + 8 * rnd(), phase = rnd() * TAU, wet = 700 + 500 * rnd();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    ph += TAU * (f + 70 * Math.exp(-t * 40)) / sr;
    const crack = t < 0.009 ? n * (1 - t / 0.009) * 1.3 : 0;
    const thud = Math.sin(ph) * Math.exp(-t * 21) * 1.1;
    const squelch = flesh(n, 260 + wet * Math.exp(-t * 14), 0.3) * Math.exp(-t * 12) * (0.55 + 0.45 * Math.sin(TAU * wob * t + phase)) * 0.9;
    d[i] = crack + dull(thud + squelch);
  }
  for (let k = 0; k < 2; k++) pop(d, sr, 0.2 + 0.14 * rnd(), 0.02 + 0.015 * rnd(), 300 + 150 * rnd(), 700 + 400 * rnd(), 0.07);
  return finish(d, sr, 1.5, 0.001, 0.04);
};

/**
 * The Retorcido's reap, played when he rears back: the blade cutting the air (a hiss that rises for CUT seconds, the
 * moment the sim makes the cut) and then ringing as it comes through.
 */
export const ceifada: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.72)), air = band(sr), air2 = band(sr), CUT = 0.35, f0 = 2500 + 700 * rnd();
  const PART = [1, 1.51, 2.27, 3.1], DECAY = [13, 17, 24, 32], AMP = [0.6, 0.5, 0.42, 0.3];
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1, u = Math.min(1, t / CUT), after = t - CUT;
    const env = after < 0 ? u * u * u : Math.exp(-after * 16);
    let v = (air(n, 350 + 2400 * u * u, 0.45) + air2(n, 700 + 2200 * u * u, 0.6) * 0.4) * env * 0.6;
    if (after >= 0) { const hit = Math.min(1, after / 0.004); for (let k = 0; k < 4; k++) v += Math.sin(TAU * f0 * PART[k] * after) * Math.exp(-after * DECAY[k]) * AMP[k] * hit; }
    d[i] = v;
  }
  return finish(d, sr, 1.2, 0.01, 0.06);
};

export const SFX: Record<string, Sfx> = { gosma, baque, tesoura, golpe, ceifada };
/** how many takes of a sound audio.ts keeps, named `gosma0`, `gosma1`…: repeated sounds must not repeat exactly */
export const TAKES: Record<string, number> = { gosma: 4, baque: 1, tesoura: 2, golpe: 3, ceifada: 3 };
