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

// ───── the Retorcido has no mouth: his voice is dry bone and the blade (nothing wet, nothing roared) ─────
/** dry joints cracking: `n` short knocks between t0 and t1, each a click through a small hard resonance */
function cracks(d: Float32Array, sr: number, rnd: Rnd, n: number, t0: number, t1: number, amp: number) {
  for (let k = 0; k < n; k++) {
    const s0 = Math.floor((t0 + (t1 - t0) * (k + rnd() * 0.8) / n) * sr), f = 900 + 1900 * rnd(), a = amp * (0.5 + 0.5 * rnd()), bp = band(sr), len = Math.floor(sr * 0.03);
    for (let i = 0; i < len && s0 + i < d.length; i++) { const t = i / sr; d[s0 + i] += (bp(t < 0.0015 ? rnd() * 2 - 1 : 0, f, 0.12) * 3 + (t < 0.001 ? rnd() - 0.5 : 0)) * Math.exp(-t * 160) * a; }
  }
}
/** the blade dragged over concrete from t0 to t1: grit through two thin metal resonances that climb from f0 to f1, stuttering */
function scrape(d: Float32Array, sr: number, rnd: Rnd, t0: number, t1: number, f0: number, f1: number, amp: number) {
  const a = band(sr), b = band(sr), s0 = Math.floor(t0 * sr), n = Math.floor((t1 - t0) * sr), rate = 34 + 20 * rnd(), ph = rnd() * TAU;
  for (let i = 0; i < n && s0 + i < d.length; i++) {
    const u = i / n, t = i / sr, x = rnd() * 2 - 1, f = f0 + (f1 - f0) * u * u;
    const stutter = 0.45 + 0.55 * Math.abs(Math.sin(TAU * rate * t * (0.6 + 0.4 * u) + ph));
    d[s0 + i] += (a(x, f, 0.06) + b(x, f * 1.83, 0.08) * 0.6) * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7 * stutter * amp;
  }
}
/** the blade struck or set ringing at `at`: inharmonic partials on f0, the low ones outlasting the high */
function ring(d: Float32Array, sr: number, at: number, f0: number, amp: number, decay: number) {
  const PART = [1, 1.47, 2.11, 2.9, 3.86], s0 = Math.floor(at * sr);
  for (let i = 0; s0 + i < d.length; i++) {
    const t = i / sr; let v = 0;
    for (let k = 0; k < PART.length; k++) v += Math.sin(TAU * f0 * PART[k] * t) * Math.exp(-t * decay * (1 + k * 0.55)) / (1 + k * 0.6);
    d[s0 + i] += v * amp * Math.min(1, t / 0.002);
  }
}
/** Waking: the joints crack one after another as he unfolds, and the blade drags a line across the floor. */
export const retAcorda: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 1.15));
  cracks(d, sr, rnd, 9, 0.02, 0.75, 0.8); scrape(d, sr, rnd, 0.3, 1.02, 1400 + 400 * rnd(), 3300 + 500 * rnd(), 0.5); ring(d, sr, 0.98, 2300 + 400 * rnd(), 0.12, 9);
  return finish(d, sr, 1.3, 0.003, 0.08);
};
/** Getting up after a knock-out: the blade scrapes free of the floor, then a few slow cracks. */
export const retLevanta: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.95));
  scrape(d, sr, rnd, 0.02, 0.5, 2600 + 400 * rnd(), 1500, 0.5); cracks(d, sr, rnd, 5, 0.35, 0.85, 0.8);
  return finish(d, sr, 1.3, 0.004, 0.06);
};
/** The lunge: the blade whipped level, a rising steel whine that breaks into a rattle of bone. */
export const retBote: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.7)), f0 = 1500 + 300 * rnd(); let ph = 0, ph2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / 0.7, f = f0 * (1 + 1.3 * u * u) * (1 + 0.012 * Math.sin(TAU * 31 * t));
    ph += TAU * f / sr; ph2 += TAU * f * 1.495 / sr;
    d[i] = (Math.sin(ph) + 0.6 * Math.sin(ph2) + 0.25 * Math.sin(ph * 2.71)) * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.5) * 22) * (0.35 + 0.4 * u);
  }
  cracks(d, sr, rnd, 7, 0.28, 0.62, 0.7);
  return finish(d, sr, 1.25, 0.004, 0.05);
};
/** Shot: the pellets ring off the blade: a hard clang, the steel singing on, a bone giving. */
export const retDor: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.75)), n = Math.floor(sr * 0.006);
  for (let i = 0; i < n; i++) d[i] += (rnd() * 2 - 1) * (1 - i / n) * 1.2;
  ring(d, sr, 0, 1250 + 350 * rnd(), 0.6, 7); ring(d, sr, 0.004, 3100 + 600 * rnd(), 0.3, 16); cracks(d, sr, rnd, 3, 0.03, 0.3, 0.6);
  return finish(d, sr, 1.5, 0.0008, 0.08);
};
/** Knocked out: the body folds in a clatter of bone and the blade clangs flat on the floor, ringing out. */
export const retCai: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 1.3)), lp = low(sr, 220), hit = 0.3 + 0.06 * rnd(); let ph = 0;
  cracks(d, sr, rnd, 8, 0.01, hit, 0.8);
  for (let i = Math.floor(hit * sr); i < d.length; i++) { const t = i / sr - hit; ph += TAU * (60 + 40 * Math.exp(-t * 25)) / sr; d[i] += Math.sin(ph) * Math.exp(-t * 14) * 0.5 + lp(rnd() * 2 - 1) * Math.exp(-t * 30) * 1.5 + (t < 0.004 ? (rnd() * 2 - 1) * 0.9 : 0); }
  ring(d, sr, hit, 980 + 200 * rnd(), 0.55, 4.5); ring(d, sr, hit + 0.11, 1040 + 200 * rnd(), 0.22, 7);   // and it bounces once
  return finish(d, sr, 1.4, 0.002, 0.12);
};
/** His step: a bare heel bone knocking the floor, and the faintest tick of the blade. */
export const retPasso: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.2)), bp = band(sr), f = 520 + 260 * rnd();
  for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = bp(t < 0.002 ? rnd() * 2 - 1 : 0, f, 0.2) * 3 * Math.exp(-t * 55) + (t < 0.0012 ? (rnd() - 0.5) * 0.8 : 0); }
  cracks(d, sr, rnd, 1, 0.03, 0.09, 0.25); ring(d, sr, 0.012 + 0.02 * rnd(), 3600 + 900 * rnd(), 0.05, 40);
  return finish(d, sr, 1.3, 0.0008, 0.03);
};

/** band-limited saw (polyBLEP) at phase `p` (0..1), phase step `dt` */
function sawB(p: number, dt: number) {
  let v = 2 * p - 1;
  if (p < dt) { const x = p / dt; v -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; v -= x * x + x + x + 1; }
  return v;
}
/** a scream's shape: length, pitch over the scream (`u` 0..1), a second voice at `ratio` rubbing against the first, roughness, shake, the mouth (formants: Hz, damping, gain) */
interface Voz {
  L: number; f: (u: number) => number; ratio: number; rough: number; vibHz: number; vibAmt: number; jitter: number;
  forms: [number, number, number][]; formSlide: number; breath: number; drive: number; att: number;
  /** a steel ring beaten into the voice (Hz): the Lâmina's */
  ringHz?: number;
}
/**
 * A throat torn open: a pulse at pitch f(u) that shakes and wanders, every other cycle weaker (the rasp of a broken
 * voice), a second voice a dissonant step away, breath, all through the mouth's resonances and driven hard.
 */
function voz(sr: number, rnd: Rnd, o: Voz): Float32Array {
  const d = new Float32Array(Math.floor(sr * o.L)), fs = o.forms.map(() => band(sr));
  let p1 = rnd(), p2 = rnd(), j1 = 0, j2 = 0, half = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / o.L;
    j1 += ((rnd() * 2 - 1) * o.jitter * 20 - j1) * 0.002; j2 += ((rnd() * 2 - 1) * o.jitter * 20 - j2) * 0.002;
    const vib = 1 + o.vibAmt * Math.sin(TAU * o.vibHz * t + 3 * u) * Math.min(1, u * 4), f = o.f(u) * vib, f1 = f * (1 + j1), f2 = f * o.ratio * (1 + j2);
    p1 += f1 / sr; if (p1 >= 1) { p1 -= 1; half ^= 1; }
    p2 += f2 / sr; if (p2 >= 1) p2 -= 1;
    const src = sawB(p1, f1 / sr) * (1 - o.rough * half) + 0.7 * sawB(p2, f2 / sr) + (rnd() * 2 - 1) * o.breath;
    const slide = 1 + o.formSlide * Math.sin(Math.PI * u);
    let v = 0; for (let k = 0; k < fs.length; k++) v += fs[k](src, o.forms[k][0] * slide, o.forms[k][1]) * o.forms[k][2];
    if (o.ringHz) v *= 0.55 + 0.45 * Math.sin(TAU * o.ringHz * t);
    const env = Math.min(1, t / o.att) * (u < 0.8 ? 1 : ((1 - u) / 0.2) ** 1.3);
    d[i] = Math.tanh(v * o.drive) * env;
  }
  return finish(d, sr, 1, 0.002, 0.04);
}
/** The Retorcido's scream: a deep, torn roar out of the chest, a growl under it and a second voice grinding a half step above, the voice breaking down at the end. */
export const retGrito: Sfx = (sr, rnd = Math.random) => {
  const L = 1.0 + 0.45 * rnd(), top = 175 + 45 * rnd(), lo = 95 + 20 * rnd(), crack = 0.55 + 0.25 * rnd();
  return voz(sr, rnd, {
    L, f: (u) => (u < 0.15 ? lo + (top - lo) * (u / 0.15) ** 0.6 : u < crack ? top * (1 + 0.05 * (u - 0.15)) : top * 0.75 * (1 - 0.3 * (u - crack))),
    ratio: 1.06 + 0.02 * rnd(), rough: 0.55, vibHz: 5.5 + 1.5 * rnd(), vibAmt: 0.05, jitter: 0.04,
    forms: [[560, 0.15, 1], [950, 0.12, 0.8], [2450, 0.1, 0.35]], formSlide: 0.15, breath: 0.35, drive: 3, att: 0.04,
  });
};
/** The Lâmina Mortal's: deeper still and not human, two voices a tritone apart, shaking fast, with steel ringing through it. */
export const lamGrito: Sfx = (sr, rnd = Math.random) => {
  const L = 0.95 + 0.4 * rnd(), top = 120 + 30 * rnd();
  return voz(sr, rnd, {
    L, f: (u) => top * (0.75 + 0.25 * Math.min(1, u / 0.1)) * (1 - 0.15 * u),
    ratio: 1.414, rough: 0.7, vibHz: 8 + 3 * rnd(), vibAmt: 0.06, jitter: 0.05,
    forms: [[430, 0.15, 1], [780, 0.12, 0.8], [2200, 0.1, 0.4]], formSlide: 0.1, breath: 0.4, drive: 3.5, att: 0.03, ringHz: 900 + 250 * rnd(),
  });
};
/** Knocked out: a low wail that sinks into a gurgle. */
export const retAgonia: Sfx = (sr, rnd = Math.random) => {
  const L = 1.2 + 0.25 * rnd(), top = 240 + 40 * rnd();
  return voz(sr, rnd, {
    L, f: (u) => top * 0.3 ** (u ** 1.4) * (u < 0.06 ? 0.8 + 0.2 * u / 0.06 : 1),
    ratio: 1.05, rough: 0.7, vibHz: 5, vibAmt: 0.05, jitter: 0.06,
    forms: [[700, 0.14, 1], [1150, 0.12, 0.6], [2500, 0.1, 0.3]], formSlide: -0.4, breath: 0.35, drive: 2.4, att: 0.02,
  });
};

// ───── O Zelador: wire, the great blade, breath under the cloth, and his own music ─────
/** A dreamer walks into the wire: the strands twang against each other and a barb drags. */
export const arame: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.6));
  for (let k = 0; k < 4; k++) ring(d, sr, 0.01 + 0.05 * k + 0.03 * rnd(), 1700 + 2600 * rnd(), 0.35 - 0.05 * k, 14 + 8 * rnd());
  scrape(d, sr, rnd, 0.02, 0.3, 3200 + 600 * rnd(), 2200, 0.35);
  return finish(d, sr, 1.4, 0.001, 0.08);
};
/** Red wire tearing up through the floor: a hard short rip that climbs, and the strands left singing. */
export const arameSobe: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.45)), lp = low(sr, 180);
  for (let i = 0; i < Math.floor(sr * 0.05); i++) { const t = i / sr; d[i] += lp(rnd() * 2 - 1) * Math.exp(-t * 60) * 4; }
  scrape(d, sr, rnd, 0, 0.16, 900 + 300 * rnd(), 4200 + 800 * rnd(), 0.8);
  ring(d, sr, 0.12, 2600 + 900 * rnd(), 0.3, 12); ring(d, sr, 0.15, 3900 + 900 * rnd(), 0.18, 18);
  return finish(d, sr, 1.5, 0.001, 0.06);
};
/** The burst with no charge: the blade knocks the floor and nothing answers. */
export const arameSeco: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.3)), lp = low(sr, 260);
  for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = lp(rnd() * 2 - 1) * Math.exp(-t * 45) * 3; }
  ring(d, sr, 0.002, 520 + 80 * rnd(), 0.35, 30);
  return finish(d, sr, 1.3, 0.001, 0.05);
};
/** The burst: the great blade driven into the floor (a deep blow, the steel groaning), then the wire running away under it. */
export const zelRajada: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 1.3)), lp = low(sr, 140); let ph = 0;
  for (let i = 0; i < d.length; i++) { const t = i / sr; ph += TAU * (48 + 50 * Math.exp(-t * 18)) / sr; d[i] = Math.sin(ph) * Math.exp(-t * 7) * 0.9 + lp(rnd() * 2 - 1) * Math.exp(-t * 20) * 3 + (t < 0.005 ? (rnd() * 2 - 1) * 0.8 : 0); }
  ring(d, sr, 0.003, 310 + 40 * rnd(), 0.5, 3.5); ring(d, sr, 0.006, 705 + 90 * rnd(), 0.25, 6);
  scrape(d, sr, rnd, 0.12, 1.15, 1300 + 300 * rnd(), 3400, 0.4);
  return finish(d, sr, 1.5, 0.001, 0.12);
};
/** His blow: no voice, only the weight of the blade pushing the air aside and a breath forced out through the cloth. */
export const zelGolpe: Sfx = (sr, rnd = Math.random) => {
  const d = new Float32Array(Math.floor(sr * 0.75)), air = band(sr), huff = band(sr), f1 = 620 + 120 * rnd();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1, u = Math.min(1, t / 0.4);
    const swish = air(n, 140 + 520 * Math.sin(Math.PI * u) ** 2, 0.5) * Math.sin(Math.PI * u) ** 2;
    const breath = huff(n, f1 - 200 * t, 0.9) * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.12) * 9) * 0.5;
    d[i] = swish + breath;
  }
  return finish(d, sr, 1.3, 0.01, 0.1);
};

/** brings a loop's peak to 0.9 (soft-clipped); no fades: its end runs into its start */
function level(d: Float32Array, drive: number): Float32Array {
  let peak = 0;
  for (let i = 0; i < d.length; i++) { d[i] = Math.tanh(d[i] * drive); peak = Math.max(peak, Math.abs(d[i])); }
  const g = peak > 1e-6 ? 0.9 / peak : 0;
  for (let i = 0; i < d.length; i++) d[i] *= g;
  return d;
}
/** He has no footsteps: he is heard breathing. In through the cloth, a wait, and a long heavy breath out with a rattle in it. */
export const zelResp: Sfx = (sr, rnd = Math.random) => {
  const L = 3.8, d = new Float32Array(Math.floor(sr * L)), a = band(sr), b = band(sr), lp = low(sr, 900);
  const bell = (t: number, t0: number, t1: number, sharp: number) => (t <= t0 || t >= t1 ? 0 : Math.sin(Math.PI * (t - t0) / (t1 - t0)) ** sharp);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = lp(rnd() * 2 - 1), inh = bell(t, 0.1, 1.35, 1.4), exh = bell(t, 1.75, 3.6, 0.8) * Math.exp(-Math.max(0, t - 2.1) * 0.9);
    const rattle = 0.75 + 0.25 * Math.sin(TAU * 27 * t) * Math.sin(TAU * 3.1 * t);
    d[i] = a(n, 520 + 260 * inh, 0.55) * inh * 0.55 + b(n, 430 - 110 * exh, 0.4) * exh * rattle;
  }
  return level(d, 1.2);
};
/** The blade on the floor as he walks: steel grinding over concrete, coming and going with each step. */
export const zelArrasto: Sfx = (sr, rnd = Math.random) => {
  const L = 2.4, d = new Float32Array(Math.floor(sr * L)), a = band(sr), b = band(sr), f = 1500 + 300 * rnd();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, x = rnd() * 2 - 1, env = Math.sin(Math.PI * t / L) ** 0.5 * (0.55 + 0.45 * Math.abs(Math.sin(TAU * t * 2.5 / L * 2)));
    d[i] = (a(x, f * (1 + 0.1 * Math.sin(TAU * t / L)), 0.07) + b(x, f * 1.9, 0.1) * 0.5) * env * (0.6 + 0.4 * Math.abs(Math.sin(TAU * 41 * t)));
  }
  return level(d, 1.2);
};
/** Sounds that loop (their end runs into their start), by name; audio.ts keeps one take of each. */
export const LOOPS: Record<string, Sfx> = { zelResp, zelArrasto };

export const SFX: Record<string, Sfx> = { gosma, baque, tesoura, golpe, ceifada, retAcorda, retLevanta, retBote, retDor, retCai, retPasso, retGrito, lamGrito, retAgonia, arame, arameSobe, arameSeco, zelRajada, zelGolpe };
/** how many takes of a sound audio.ts keeps, named `gosma0`, `gosma1`…: repeated sounds must not repeat exactly */
export const TAKES: Record<string, number> = { gosma: 4, baque: 1, tesoura: 2, golpe: 3, ceifada: 3, retAcorda: 2, retLevanta: 2, retBote: 2, retDor: 3, retCai: 2, retPasso: 4, retGrito: 4, lamGrito: 4, retAgonia: 2, arame: 3, arameSobe: 3, arameSeco: 1, zelRajada: 2, zelGolpe: 3 };
