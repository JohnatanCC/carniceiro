import type { Rnd } from './sfx';
import { Mix, svf, toca, pan2, hall, mestre, subida, shepard, type Musica, type Timbre } from './zelMusica';

/**
 * The Carniceiro's music, built sample by sample like the Zelador's (zelMusica.ts): an original industrial horror
 * piece, dirty and distorted, in four sections by distance (terror.ts) — far, near, very near, the chase. All four share
 * tempo (136 bpm), key and length, so audio.ts crosses from one to the next at the same point in the bar.
 *
 * What drives it is a pulse that speeds up as he comes: a slow heartbeat once a bar far away, twice a bar near, on every
 * beat very near; in the chase it turns into a machine — kicks on eighths, then sixteenths, then a roll that runs into
 * the top of the loop. Over it: a rotten, clipped bass, a drone grinding a half step against itself, the tritone,
 * screeching clusters, metal struck and scraped, and a tone that never stops rising.
 */

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const vq = (v: number) => Math.round(v * 20) / 20;

// ---- instruments ----
/** two low saws grinding a few cents apart, driven: the floor under everything */
const DRONE: Timbre = { vozes: 4, cents: 28, att: 1.4, rel: 1.6, corte: 420, q: 0.6, dist: 4, largura: 1, send: 0.3, ganho: 0.34 };
/** the bass: short, clipped hard, the filter snapping shut */
const PODRE: Timbre = { vozes: 2, cents: 14, att: 0.004, rel: 0.07, dec: 0.16, corte: 650, corteDe: 2600, corteT: 0.04, q: 0.8, dist: 10, hp: 35, largura: 0.25, send: 0.05, ganho: 0.5 };
/** strings that saw instead of play: a cluster, tremolo, overdriven */
const SERRA: Timbre = { vozes: 3, cents: 32, att: 0.03, rel: 0.35, corte: 5200, q: 0.5, dist: 5, trem: 17, vib: 0.004, largura: 1.4, send: 0.5, ganho: 0.06 };
/** a moan from many throats, wobbling, breathy */
const GEMIDO: Timbre = { vozes: 3, cents: 22, att: 0.9, rel: 1.3, corte: 0, form: [[560, 1], [980, 0.5], [2500, 0.18]], vib: 0.014, ruido: 0.12, dist: 1.6, largura: 0.9, send: 0.6, ganho: 0.1 };
/** the blast: a wide wall of saws, driven to pieces, the filter falling */
const MURRO: Timbre = { vozes: 6, cents: 30, att: 0.015, rel: 1.4, corte: 2400, corteDe: 90, corteT: 0.4, q: 0.6, dist: 9, largura: 1.2, send: 0.45, ganho: 0.3 };

/** a heartbeat: the lub and the dub, low and swollen, clipped */
function coracao(x: Mix, t: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `coracao|${vel}`, 0.6, 0.12, (L, R) => {
    const sr = x.sr; let p1 = 0, p2 = 0;
    for (let i = 0; i < L.length; i++) {
      const a = i / sr, b = a - 0.17;
      p1 += TAU * (38 + 44 * Math.exp(-a * 30)) / sr;
      let v = Math.sin(p1) * Math.exp(-a * 13);
      if (b > 0) { p2 += TAU * (34 + 36 * Math.exp(-b * 30)) / sr; v += Math.sin(p2) * Math.exp(-b * 15) * 0.7; }
      v = Math.tanh(v * 2.6) * 0.8 * vel * Math.min(1, i / (0.002 * sr));
      L[i] = v; R[i] = v;
    }
  });
}
/** a kick with the life clipped out of it */
function bumbo(x: Mix, t: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `cbumbo|${vel}`, 0.3, 0.03, (L, R) => {
    const sr = x.sr; let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const a = i / sr; ph += TAU * (44 + 150 * Math.exp(-a * 45)) / sr;
      const v = Math.tanh((Math.sin(ph) * Math.exp(-a * 11) + (x.rnd() * 2 - 1) * Math.exp(-a * 500) * 0.5) * 4) * 0.7 * vel * Math.min(1, i / (0.001 * sr));
      L[i] = v; R[i] = v;
    }
  });
}
/** an industrial snare: noise, a dull body and a ring of tin, all through the same overdrive */
function pancada(x: Mix, t: number, vel: number, pan = 0) {
  vel = vq(vel);
  x.toca(t, `pancada|${vel}|${pan}|${Math.floor(x.rnd() * 3)}`, 0.45, 0.35, (L, R) => {
    const sr = x.sr, f = svf(sr), [gl, gr] = pan2(pan);
    for (let i = 0; i < L.length; i++) {
      const a = i / sr; f.run(x.rnd() * 2 - 1, 1500, 0.4);
      const body = Math.sin(TAU * 170 * a) * Math.exp(-a * 30), tin = (Math.sin(TAU * 1730 * a) + Math.sin(TAU * 2650 * a) * 0.7) * Math.exp(-a * 18) * 0.35;
      const v = Math.tanh((body * 0.8 + f.bp * 1.6 * Math.exp(-a * 14) + tin) * 3.5) * 0.36 * vel * Math.min(1, i / (0.001 * sr));
      L[i] = v * gl * 1.2; R[i] = v * gr * 1.2;
    }
  });
}
/** a pipe or a chain struck: inharmonic partials, ring-modulated, quick to die */
function metal(x: Mix, t: number, vel: number, base = 520, pan = 0, longo = 1) {
  vel = vq(vel);
  x.toca(t, `metal|${vel}|${base}|${pan}|${longo}`, 1.6 * longo, 0.55, (L, R) => {
    const sr = x.sr, [gl, gr] = pan2(pan), P = [[1, 1, 7], [1.47, 0.8, 9], [2.09, 0.6, 11], [2.56, 0.5, 13], [3.39, 0.35, 16], [4.21, 0.25, 20]];
    for (let i = 0; i < L.length; i++) {
      const a = i / sr; let v = 0;
      for (const [r, g, d] of P) v += Math.sin(TAU * base * r * a + r * 3) * g * Math.exp(-a * d / longo);
      v *= 0.6 + 0.4 * Math.sin(TAU * base * 0.71 * a);   // the clang: ring-modulated against itself
      v = Math.tanh((v + (x.rnd() * 2 - 1) * Math.exp(-a * 400)) * 1.8) * 0.16 * vel * Math.min(1, i / (0.001 * sr));
      L[i] = v * gl; R[i] = v * gr;
    }
  });
}
/** metal dragged over metal: a resonant whine catching and slipping, over `dur` */
function raspa(x: Mix, t: number, dur: number, vel: number, base = 1400, pan = 0) {
  x.toca(t, null, dur, 0.6, (L, R) => {
    const sr = x.sr, n = L.length, a = svf(sr), b = svf(sr);
    let stick = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / sr, u = i / n;
      if (i % Math.round(sr / 38) === 0) stick = 0.35 + 0.65 * x.rnd();   // stick and slip
      const f = base * (1 + 0.25 * Math.sin(TAU * 0.6 * tt) + 0.3 * u);
      a.run(x.rnd() * 2 - 1, f, 0.012); b.run(x.rnd() * 2 - 1, f * 2.37, 0.02);
      const e = Math.sin(Math.PI * u) ** 1.4 * stick * vel, v = Math.tanh((a.bp * 0.9 + b.bp * 0.4) * 2.5) * e * 0.22;
      const p = clamp(pan + Math.sin(TAU * 0.25 * tt) * 0.5, -1, 1);
      L[i] = v * (1 - p) * 0.7; R[i] = v * (1 + p) * 0.7;
    }
  });
}
/** a hiss of noise chopped into pieces: the static between hits */
function estatica(x: Mix, t: number, dur: number, vel: number, cortes = 16) {
  x.toca(t, null, dur, 0.15, (L, R) => {
    const sr = x.sr, n = L.length, f = svf(sr), seg = Math.max(1, Math.floor(n / cortes));
    let on = 1;
    for (let i = 0; i < n; i++) {
      if (i % seg === 0) on = x.rnd() < 0.6 ? 1 : 0;
      f.run(x.rnd() * 2 - 1, 3000, 0.7);
      const v = f.bp * on * vel * 0.28 * Math.min(1, (n - i) / (0.005 * sr));
      L[i] = v; R[i] = -v * 0.8;
    }
  });
}

// ---- the piece ----
const PASSO = 60 / 136 / 4, POR = 16, COMP = 8;
const q = (c: number, s: number) => (c * POR + s) * PASSO;
/** sixteenths between beats of the pulse, section by section: once a bar far, twice near, every beat very near; the chase on eighths, then sixteenths */
export const PULSO = [16, 8, 4, 2, 1] as const;
const BEAT = PASSO * 4, BAR = BEAT * 4;
/** the roots, bar by bar: C held, a half step up and back, then the tritone and a step down into the top */
const RAIZ = [36, 36, 37, 36, 36, 37, 42, 41];
/** the chase: the same ground, but the tritone comes twice and the last bar climbs out of it */
const RAIZ_FUGA = [36, 36, 42, 36, 37, 37, 42, 43];

function arranjo(x: Mix, b: number) {
  if (b === 3) { fuga(x); return; }
  // far: the grinding drone, a slow heartbeat once a bar, metal somewhere in the dark
  for (let c = 0; c < COMP; c += 2) toca(x, q(c, 0), BAR * 2 - 0.2, [RAIZ[c] - 12, RAIZ[c], RAIZ[c] + 1], 0.45 + 0.15 * b, DRONE);
  const pulso = PULSO[b];   // the heart speeds up as he comes
  for (let s = 0; s < COMP * POR; s += pulso) coracao(x, x.solto(s * PASSO, 4), b === 0 ? 0.55 : b === 1 ? 0.7 : 0.8);
  raspa(x, q(1, 4), 3.4, 0.45 + 0.1 * b, 1200, -0.5); raspa(x, q(5, 8), 3, 0.4 + 0.1 * b, 1700, 0.5);
  metal(x, q(3, 10), 0.4 + 0.15 * b, 380, 0.6, 2.2);
  toca(x, q(0, 0) + 0.3, BAR * 4 - 0.5, [RAIZ[0] + 12, RAIZ[0] + 13], 0.4 + 0.2 * b, GEMIDO, -0.2);
  toca(x, q(4, 0) + 0.3, BAR * 4 - 0.5, [RAIZ[4] + 12, RAIZ[4] + 18], 0.4 + 0.2 * b, GEMIDO, 0.2);
  if (b < 1) return;
  // near: the rotten bass on the beat, a cluster sawing quietly, metal on the off-beats
  for (let c = 0; c < COMP; c++) {
    const r = RAIZ[c];
    for (let bt = 0; bt < 4; bt++) toca(x, x.solto(q(c, bt * 4), 3), 0.16, [r], (bt === 0 ? 0.85 : 0.6) * (0.75 + 0.1 * b), PODRE, -0.1);
    if (c % 2) metal(x, q(c, 6), 0.5, 560 + 40 * (c % 3), -0.6); metal(x, q(c, 14), 0.45, 610, 0.6);
  }
  for (let c = 0; c < COMP; c += 2) toca(x, q(c, 0), BAR * 2, [RAIZ[c] + 24, RAIZ[c] + 25], 0.45 + 0.15 * b, SERRA, 0.3);
  raspa(x, q(3, 0), 2.6, 0.5, 2100, 0.2);
  if (b < 2) return;
  // very near: bass on eighths, kick on 1 and 3, the snare on 2 and 4, the screech up high, static before the top
  for (let c = 0; c < COMP; c++) {
    const r = RAIZ[c];
    for (let e = 0; e < 8; e++) if (e % 2) toca(x, x.solto(q(c, e * 2), 3), 0.1, [r + (e === 7 ? 12 : 0)], 0.6, PODRE, 0.1);
    bumbo(x, x.solto(q(c, 0), 3), 0.85); bumbo(x, x.solto(q(c, 8), 3), 0.75);
    pancada(x, x.solto(q(c, 4), 3), 0.7, -0.15); pancada(x, x.solto(q(c, 12), 3), 0.8, 0.15);
  }
  for (let c = 0; c < COMP; c += 2) toca(x, q(c, 0), BAR * 2, [RAIZ[c] + 36, RAIZ[c] + 37], 0.55, SERRA, -0.4);
  toca(x, q(6, 0), BAR, [RAIZ[6] - 12, RAIZ[6]], 0.6, MURRO);
  estatica(x, q(7, 8), BAR / 2, 0.6);
  subida(x, q(7, 0), q(8, 0), 0.55);
}

/**
 * The chase: the heart becomes a machine. Kicks on eighths, sixteenths from bar 4, a snare roll the last bar that
 * doubles twice into the top; the bass hammers sixteenths in threes against the bar; a blast on the tritone every two
 * bars; two clusters screeching a half step apart; metal on every off-beat; a tone rising for ever under it all.
 */
function fuga(x: Mix) {
  shepard(x, q(COMP, 0), 1.1);
  for (let c = 0; c < COMP; c++) {
    const r = RAIZ_FUGA[c], cr = 0.74 + 0.035 * c;
    toca(x, q(c, 0), BAR - 0.05, [r - 12, r, r + 1], cr, DRONE);
    for (let s = 0; s < POR; s++) {
      const t = x.solto(q(c, s), 2), acc = [0, 3, 6, 9, 12, 14].includes(s);
      toca(x, t, 0.1, [r + (acc ? 12 : 0)], (acc ? 1 : 0.7) * cr, PODRE, acc ? 0.15 : -0.15);
      // the machine speeds up: eighths, then sixteenths from bar 4
      if (s % (c >= 4 ? PULSO[4] : PULSO[3]) === 0) bumbo(x, t, (s % 4 === 0 ? 1 : 0.7) * cr);
      if (s % 4 === 2) metal(x, t, 0.55 * cr, 600 + 25 * c, s % 8 === 2 ? -0.7 : 0.7, 0.6);
      if (s % 4 === 0) coracao(x, t, 0.8);
    }
    // the snare: 2 and 4, then every beat, then a roll
    if (c < 6) { pancada(x, q(c, 4), cr, -0.2); pancada(x, q(c, 12), cr, 0.2); }
    else if (c === 6) for (let bt = 0; bt < 4; bt++) pancada(x, q(c, bt * 4), cr, bt % 2 ? 0.2 : -0.2);
    else {
      for (let s = 0; s < 8; s += 2) pancada(x, q(c, s), 0.7 + s * 0.03, s % 4 ? 0.3 : -0.3);
      for (let h = 0; h < 16; h++) pancada(x, q(c, 8) + h * PASSO / 2, 0.6 + h * 0.025, h % 2 ? 0.35 : -0.35);
    }
    metal(x, q(c, 15), 0.7 * cr, 820 + 40 * c, c % 2 ? -0.5 : 0.5);
  }
  // a blast on every turn, the tritone in it
  for (const c of [0, 2, 4, 6]) toca(x, q(c, 0), BAR * 1.6, [RAIZ_FUGA[c] - 12, RAIZ_FUGA[c], RAIZ_FUGA[c] + 6], c === 0 ? 1 : 0.85, MURRO);
  // two clusters screeching, a half step apart, and the moan under them
  for (let c = 0; c < COMP; c += 2) {
    const r = RAIZ_FUGA[c];
    toca(x, q(c, 0), BAR * 2, [r + 36, r + 37], 0.7 + 0.05 * c, SERRA, -0.5);
    toca(x, q(c, 0) + 0.02, BAR * 2, [r + 43, r + 44], 0.55 + 0.06 * c, SERRA, 0.5);
    toca(x, q(c, 0) + 0.1, BAR * 2 - 0.2, [r + 12, r + 13, r + 18], 0.75, GEMIDO);
  }
  raspa(x, q(1, 8), 2.2, 0.7, 2300, -0.4); raspa(x, q(4, 8), 2.2, 0.75, 2800, 0.4);
  estatica(x, q(3, 12), BEAT, 0.7, 8); estatica(x, q(7, 0), BAR, 0.8, 32);
  subida(x, q(6, 0), q(8, 0), 1);
}

/** a dirty bus: an uneven overdrive over the whole mix, so it breaks up as it gets loud */
function sujo(m: Mix, k: number) {
  for (const d of [m.L, m.R]) for (let i = 0; i < d.length; i++) { const v = d[i] * k; d[i] = (Math.tanh(v) + 0.25 * Math.tanh(v * 3) * Math.abs(Math.tanh(v))) / k; }
}

/** Seconds in one loop (all four sections are this long). */
export const DURACAO_CARNE = q(COMP, 0);
/** Section `band` (0 far … 3 chase). */
export function carnMusica(band: number): Musica {
  return (sr, rnd: Rnd = Math.random) => {
    const b = clamp(Math.round(band), 0, 3), x = new Mix(sr, Math.round(DURACAO_CARNE * sr), rnd);
    arranjo(x, b);
    if (b >= 2) sujo(x, b === 3 ? 1.7 : 1.3);
    hall(x, b >= 3 ? 1.4 : 2.4);   // the chase drier: on top of you
    return mestre(x, [0.3, 0.36, 0.42, 0.48][b]);
  };
}
/** The name audio.terror plays it under (`own`): the built loops are `carnMusica0` … `carnMusica3`. */
export const CARNE = 'carnMusica';
export const CARN_MUSICAS: Record<string, Musica> = Object.fromEntries([0, 1, 2, 3].map((b) => [CARNE + b, carnMusica(b)]));
