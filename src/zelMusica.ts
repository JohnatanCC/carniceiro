import type { Rnd } from './sfx';

/**
 * The Zelador's music, built sample by sample: heavy orchestral rock ("Marcha de Ferro"), in four sections by distance
 * (terror.ts): far, near, very near, the chase. The four sections share tempo,
 * key and length and are layers of one piece (each adds instruments to the one before), so audio.ts can cross from one
 * to the next at the same point in the bar and the music grows instead of changing. Stereo, and every section loops
 * clean: notes and the reverb's tail that run past the end are written back over the start.
 */
export type Musica = (sr: number, rnd?: Rnd) => [Float32Array, Float32Array];

const TAU = Math.PI * 2;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** one rendered note or hit: its two channels and how much of it goes to the reverb */
interface Clip { l: Float32Array; r: Float32Array; send: number }
/**
 * The stereo bus a section is written into, plus a mono send to the reverb; writes past the end wrap to the start.
 * A note or hit that comes back the same (same instrument, notes, length, strength) is rendered once and reused.
 */
export class Mix {
  readonly L: Float32Array; readonly R: Float32Array; readonly S: Float32Array;
  private cache = new Map<string, Clip>();
  constructor(readonly sr: number, readonly N: number, readonly rnd: Rnd) { this.L = new Float32Array(N); this.R = new Float32Array(N); this.S = new Float32Array(N); }
  /** the clip under `key` (rendered by `fill` into `secs` of silence the first time; null: never kept), mixed in at `t` */
  toca(t: number, key: string | null, secs: number, send: number, fill: (l: Float32Array, r: Float32Array) => number | void) {
    let c = key === null ? undefined : this.cache.get(key);
    if (!c) {
      const n = Math.max(1, Math.round(secs * this.sr)), l = new Float32Array(n), r = new Float32Array(n), used = fill(l, r);
      c = { l: used ? l.subarray(0, used) : l, r: used ? r.subarray(0, used) : r, send };
      if (key !== null) this.cache.set(key, c);
    }
    const { L, R, S, N } = this, n0 = Math.max(0, Math.round(t * this.sr)), { l, r } = c, s = c.send;
    for (let i = 0, k = n0 % N; i < l.length; i++, k++) { if (k >= N) k -= N; L[k] += l[i]; R[k] += r[i]; S[k] += (l[i] + r[i]) * s; }
  }
  /** a little looseness: ±`ms` in time */
  solto(t: number, ms = 6) { return t + (this.rnd() * 2 - 1) * ms / 1000; }
}

/** a state-variable filter: `lp` and `bp` read after each `run` */
export function svf(sr: number) {
  let lo = 0, bp = 0;
  const o = {
    lp: 0, bp: 0,
    run(x: number, f: number, damp: number) {
      const k = 2 * Math.sin(Math.PI * Math.min(f, sr / 6.5) / sr);
      lo += k * bp; bp += k * (x - lo - damp * bp); o.lp = lo; o.bp = bp; return lo;
    },
  };
  return o;
}
/** band-limited saw (polyBLEP) at phase `p` (0..1), phase step `dt` */
export function saw(p: number, dt: number) {
  let v = 2 * p - 1;
  if (p < dt) { const x = p / dt; v -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; v -= x * x + x + x + 1; }
  return v;
}

/** how a sustained instrument sounds: an ensemble of detuned saws through a filter (or formants), maybe driven */
export interface Timbre {
  vozes: number; cents: number; att: number; rel: number;
  /** seconds for the level to fall by e (plucked/short); none: held */
  dec?: number;
  corte: number; corteDe?: number; corteT?: number; q?: number;
  vib?: number; trem?: number; dist?: number; hp?: number;
  form?: [number, number][];
  largura?: number; send: number; ganho: number; ruido?: number;
}
const CORDAS: Timbre = { vozes: 4, cents: 16, att: 0.35, rel: 0.6, corte: 2600, q: 1.1, vib: 0.0035, largura: 0.7, send: 0.45, ganho: 0.14 };
const CORDAS_GRAVES: Timbre = { ...CORDAS, corte: 800, att: 0.6, rel: 1.2, ganho: 0.5, largura: 0.4 };
const SPICCATO: Timbre = { vozes: 3, cents: 12, att: 0.006, rel: 0.08, dec: 0.09, corte: 2200, corteDe: 5200, corteT: 0.05, q: 1, largura: 0.6, send: 0.35, ganho: 0.3 };
const CELLO_STAC: Timbre = { vozes: 3, cents: 10, att: 0.008, rel: 0.1, dec: 0.16, corte: 900, corteDe: 2600, corteT: 0.06, q: 0.9, largura: 0.3, send: 0.3, ganho: 0.42 };
const TREMOLO: Timbre = { ...CORDAS, trem: 13, corte: 4200, ganho: 0.15, largura: 0.9 };
const METAIS: Timbre = { vozes: 3, cents: 9, att: 0.09, rel: 0.45, corte: 1100, corteDe: 260, corteT: 0.12, q: 0.8, dist: 1.6, vib: 0.002, largura: 0.35, send: 0.5, ganho: 0.3 };
const TROMPAS: Timbre = { ...METAIS, att: 0.5, rel: 0.9, corte: 700, corteDe: 200, corteT: 0.4, dist: 1.2, ganho: 0.3 };
const BRAAM: Timbre = { vozes: 5, cents: 18, att: 0.04, rel: 1.6, corte: 1800, corteDe: 120, corteT: 0.35, q: 0.7, dist: 3, largura: 1, send: 0.6, ganho: 0.35 };
const CORO_A: Timbre = { vozes: 3, cents: 14, att: 0.7, rel: 1.2, corte: 0, form: [[760, 1], [1150, 0.55], [2600, 0.25]], vib: 0.006, largura: 0.8, send: 0.6, ganho: 0.12, ruido: 0.05 };
const CORO_O: Timbre = { ...CORO_A, form: [[430, 1], [800, 0.4], [2800, 0.08]], ganho: 0.12 };
const GUITARRA: Timbre = { vozes: 2, cents: 7, att: 0.003, rel: 0.06, corte: 3100, q: 0.75, dist: 14, hp: 110, largura: 1.8, send: 0.12, ganho: 0.16 };
const ABAFADA: Timbre = { ...GUITARRA, dec: 0.07, corte: 1500, ganho: 0.2 };
const BAIXO: Timbre = { vozes: 2, cents: 5, att: 0.005, rel: 0.08, corte: 500, q: 0.9, dist: 1.5, largura: 0.1, send: 0.05, ganho: 0.65 };

const IDS = new Map<Timbre, number>();
const id = (T: Timbre) => { let k = IDS.get(T); if (k === undefined) IDS.set(T, (k = IDS.size)); return k; };
/** plays the notes `ms` (MIDI) together for `dur` s from `t` with timbre `T`, centred on `pan` */
export function toca(x: Mix, t: number, dur: number, ms: number[], vel: number, T: Timbre, pan = 0) {
  vel = Math.round(vel * 20) / 20;
  x.toca(t, `t${id(T)}|${ms.join(',')}|${dur.toFixed(3)}|${vel}|${pan.toFixed(2)}`, dur + T.rel, T.send, (L, R) => render(x, dur, ms, vel, T, pan, L, R));
}
function render(x: Mix, dur: number, ms: number[], vel: number, T: Timbre, pan: number, L: Float32Array, R: Float32Array): number | void {
  const sr = x.sr, nd = Math.max(1, Math.round(dur * sr)), nr = Math.max(1, Math.round(T.rel * sr)), na = Math.max(1, Math.round(T.att * sr));
  const vs: { ph: number; dt: number; gl: number; gr: number }[] = [];
  for (const m of ms) for (let j = 0; j < T.vozes; j++) {
    const off = T.vozes > 1 ? (j / (T.vozes - 1)) * 2 - 1 : 0, p = clamp(pan + off * (T.largura ?? 0.6), -1, 1), a = (p + 1) * Math.PI / 4;
    vs.push({ ph: x.rnd(), dt: hz(m) * 2 ** (off * T.cents / 1200) / sr, gl: Math.cos(a), gr: Math.sin(a) });
  }
  const g = T.ganho * vel / Math.sqrt(vs.length) * (T.dist ? 1.6 : 1), fL = svf(sr), fR = svf(sr);
  const forms = T.form?.map(() => [svf(sr), svf(sr)] as const);
  const decK = T.dec ? Math.exp(-1 / (T.dec * sr)) : 1, vibR = TAU * 5.1 / sr, vibPh = x.rnd() * TAU, tremR = T.trem ? TAU * T.trem / sr : 0;
  const hpA = T.hp ? 1 - Math.exp(-TAU * T.hp / sr) : 0; let hL = 0, hR = 0;
  let dk = 1, held = 1;
  for (let i = 0, total = Math.min(L.length, nd + nr); i < total; i++) {
    let e = (i < na ? i / na : 1) * dk; dk *= decK;
    if (i < nd) held = e; else e = held * (1 - (i - nd) / nr);
    if (T.dec && dk < 2e-4) return i;
    const vib = T.vib ? 1 + T.vib * Math.sin(vibR * i + vibPh) * Math.min(1, i / (0.5 * sr)) : 1;
    let l = 0, r = 0;
    for (const v of vs) { v.ph += v.dt * vib; if (v.ph >= 1) v.ph -= 1; const s = saw(v.ph, v.dt); l += s * v.gl; r += s * v.gr; }
    if (T.ruido) { const n = (x.rnd() * 2 - 1) * T.ruido; l += n; r += n; }
    if (hpA) { hL += (l - hL) * hpA; hR += (r - hR) * hpA; l -= hL; r -= hR; }
    if (T.dist) { l = Math.tanh(l * T.dist); r = Math.tanh(r * T.dist); }
    if (forms) {
      let a = 0, b = 0;
      for (let k = 0; k < forms.length; k++) { const [f, gk] = T.form![k]; forms[k][0].run(l, f, 0.13); forms[k][1].run(r, f * 1.01, 0.13); a += forms[k][0].bp * gk; b += forms[k][1].bp * gk; }
      l = a * 2.2; r = b * 2.2;
    } else {
      const c = T.corteDe !== undefined ? T.corte + (T.corteDe - T.corte) * Math.exp(-i / ((T.corteT ?? 0.1) * sr)) : T.corte;
      l = fL.run(l, c, T.q ?? 1); r = fR.run(r, c, T.q ?? 1);
    }
    const k = e * g * (tremR ? 0.55 + 0.45 * Math.sin(tremR * i) : 1);
    L[i] = l * k; R[i] = r * k;
  }
}

// ---- percussion and the Zelador's steel ----
export function pan2(p: number): [number, number] { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; }
const vq = (v: number) => Math.round(v * 20) / 20;
function bumbo(x: Mix, t: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `kick|${vel}`, 0.42, 0.04, (L, R) => {
    const sr = x.sr; let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr; ph += TAU * (46 + 120 * Math.exp(-tt * 40)) / sr;
      L[i] = R[i] = Math.tanh((Math.sin(ph) * Math.exp(-tt * 8) + (x.rnd() * 2 - 1) * Math.exp(-tt * 700) * 0.35) * 1.8) * 0.85 * vel;
    }
  });
}
function caixa(x: Mix, t: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `snare|${vel}|${Math.floor(x.rnd() * 3)}`, 0.4, 0.35, (L, R) => {
    const sr = x.sr, f = svf(sr);
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr; f.run(x.rnd() * 2 - 1, 2100, 0.5);
      const v = (Math.sin(TAU * 188 * tt) * Math.exp(-tt * 24) * 0.6 + Math.sin(TAU * 320 * tt) * Math.exp(-tt * 32) * 0.25 + f.bp * Math.exp(-tt * 12) * 1.1) * 0.42 * vel;
      L[i] = v * 0.95; R[i] = v;
    }
  });
}
function taiko(x: Mix, t: number, vel: number, tom = 1, pan = 0) {
  vel = vq(vel);
  x.toca(t, `taiko|${vel}|${tom}|${pan}`, 1.3, 0.5, (L, R) => {
    const sr = x.sr, [gl, gr] = pan2(pan), f = svf(sr); let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr; ph += TAU * (40 + 75 * Math.exp(-tt * 16)) * tom / sr; f.run(x.rnd() * 2 - 1, 380 * tom, 0.8);
      const v = Math.tanh((Math.sin(ph) * Math.exp(-tt * 4.5) + f.lp * Math.exp(-tt * 28) * 1.4) * 1.5) * 0.85 * vel;
      L[i] = v * gl; R[i] = v * gr;
    }
  });
}
function timpano(x: Mix, t: number, m: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `timp|${m}|${vel}`, 2.4, 0.55, (L, R) => {
    const sr = x.sr, f0 = hz(m), f = svf(sr), P = [[1, 1, 2.2], [1.504, 0.5, 3.2], [1.742, 0.3, 4], [2, 0.22, 5]];
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr, bend = 1 + 0.035 * Math.exp(-tt * 10); let v = 0;
      for (const [r, a, d] of P) v += Math.sin(TAU * f0 * r * bend * tt) * a * Math.exp(-tt * d);
      f.run(x.rnd() * 2 - 1, 700, 0.9); v = (v + f.lp * Math.exp(-tt * 50) * 1.2) * 0.34 * vel;
      L[i] = v; R[i] = v * 0.9;
    }
  });
}
function prato(x: Mix, t: number, vel: number, len = 2.6) {
  vel = vq(vel);
  x.toca(t, `crash|${vel}|${len}`, len, 0.3, (L, R) => {
    const sr = x.sr, a = svf(sr), b = svf(sr);
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr, e = Math.min(1, i / (0.002 * sr)) * Math.exp(-tt * 1.6) * 0.3 * vel;
      a.run(x.rnd() * 2 - 1, 6500, 0.4); b.run(x.rnd() * 2 - 1, 7200, 0.4);
      L[i] = (a.bp + (x.rnd() * 2 - 1) * 0.3) * e; R[i] = (b.bp + (x.rnd() * 2 - 1) * 0.3) * e;
    }
  });
}
function chimbal(x: Mix, t: number, vel: number) {
  vel = vq(vel);
  x.toca(t, `hat|${vel}|${Math.floor(x.rnd() * 3)}`, 0.09, 0.1, (L, R) => {
    const sr = x.sr, f = svf(sr);
    for (let i = 0; i < L.length; i++) { f.run(x.rnd() * 2 - 1, 8000, 0.5); const v = f.bp * Math.exp(-i / sr * 55) * 0.24 * vel; L[i] = v * 0.7; R[i] = v; }
  });
}
/** steel struck: inharmonic partials ringing out (the wire, the blade) */
function bigorna(x: Mix, t: number, vel: number, base = 410, pan = 0) {
  vel = vq(vel);
  x.toca(t, `anvil|${vel}|${base}|${pan}`, 2.6, 0.55, (L, R) => {
    const sr = x.sr, [gl, gr] = pan2(pan), P = [[1, 1, 2.4], [2.76, 0.7, 3.4], [5.4, 0.45, 5], [8.93, 0.3, 7], [13.34, 0.18, 10]];
    for (let i = 0; i < L.length; i++) {
      const tt = i / sr; let v = 0;
      for (const [r, a, d] of P) v += Math.sin(TAU * base * r * tt + r) * a * Math.exp(-tt * d);
      v = (v + (x.rnd() * 2 - 1) * Math.exp(-tt * 300) * 0.8) * 0.14 * vel;
      L[i] = v * gl; R[i] = v * gr;
    }
  });
}
/** a wire bowed: a whistling, wavering ring through noise, rising and falling over `dur` */
export function arranhao(x: Mix, t: number, dur: number, vel: number, base = 1900) {
  x.toca(t, null, dur, 0.7, (L, R) => {
    const sr = x.sr, n = L.length, a = svf(sr), b = svf(sr);
    for (let i = 0; i < n; i++) {
      const tt = i / sr, u = i / n, f = base * (1 + 0.05 * Math.sin(TAU * 0.8 * tt) + 0.12 * u), e = Math.sin(Math.PI * u) ** 1.6 * vel;
      a.run(x.rnd() * 2 - 1, f, 0.015); b.run(x.rnd() * 2 - 1, f * 1.5, 0.02);
      const v = (a.bp * 0.6 + b.bp * 0.3 + Math.sin(TAU * f * 0.5 * tt) * 0.05) * e * 0.3, p = Math.sin(TAU * 0.3 * tt) * 0.7;
      L[i] = v * (1 - p) * 0.7; R[i] = v * (1 + p) * 0.7;
    }
  });
}
/** noise sweeping up into `t1`, then cut: the lift into the top of the loop */
export function subida(x: Mix, t0: number, t1: number, vel: number) {
  x.toca(t0, null, t1 - t0, 0.3, (L, R) => {
    const sr = x.sr, n = L.length, a = svf(sr), b = svf(sr);
    for (let i = 0; i < n; i++) {
      const u = i / n, f = 250 * 28 ** u, e = u ** 2.2 * Math.min(1, (n - i) / (0.015 * sr)) * vel * 0.5;
      a.run(x.rnd() * 2 - 1, f, 0.3); b.run(x.rnd() * 2 - 1, f * 1.03, 0.3);
      L[i] = a.bp * e; R[i] = b.bp * e;
    }
  });
}

/** Freeverb-style hall over the send, run round the loop twice so its tail at the end is the tail at the start */
export function hall(m: Mix, wet: number) {
  const { sr, N, S, L, R } = m, k = sr / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], alls = [556, 441, 341, 225];
  for (const [out, spread] of [[L, 0], [R, 23]] as const) {
    const cb = combs.map((d) => ({ b: new Float32Array(Math.round((d + spread) * k * 1.25)), i: 0, f: 0 }));
    const ab = alls.map((d) => ({ b: new Float32Array(Math.round((d + spread) * k)), i: 0 }));
    for (let j = 0; j < 2 * N; j++) {
      const inp = S[j % N] * 0.015; let y = 0;
      for (const c of cb) { const o = c.b[c.i]; c.f = o * 0.75 + c.f * 0.25; c.b[c.i] = inp + c.f * 0.86; if (++c.i >= c.b.length) c.i = 0; y += o; }
      for (const a of ab) { const o = a.b[a.i]; const v = -y + o; a.b[a.i] = y + o * 0.5; if (++a.i >= a.b.length) a.i = 0; y = v; }
      if (j >= N) out[j - N] += y * wet;
    }
  }
}
/** the end of the chain: rumble taken out (round the loop too), the same gain for every section, soft-clipped */
export function mestre(m: Mix, ganho: number): [Float32Array, Float32Array] {
  const a = 1 - Math.exp(-TAU * 28 / m.sr);
  for (const d of [m.L, m.R]) {
    let lo = 0;
    for (let j = 0; j < 2 * m.N; j++) { const i = j % m.N, x = d[i]; lo += (x - lo) * a; if (j >= m.N) d[i] = Math.tanh((x - lo) * ganho); }
  }
  return [m.L, m.R];
}

interface Grade { /** seconds per grid step */ passo: number; /** steps per bar */ porCompasso: number; compassos: number }
const dur = (g: Grade) => g.passo * g.porCompasso * g.compassos;
/** when step `s` of bar `c` falls */
const quando = (g: Grade, c: number, s: number) => (c * g.porCompasso + s) * g.passo;

// ---- Marcha de Ferro — D minor, 100 bpm, 8 bars of 4/4 in sixteenths (Dm Dm B♭ B♭ Gm Gm A A) ----
const GA: Grade = { passo: 0.15, porCompasso: 16, compassos: 8 };
const ACA = [
  { g: 38, pad: [50, 57, 62, 65], coro: [62, 65, 69] }, { g: 38, pad: [50, 57, 62, 65], coro: [62, 65, 69] },
  { g: 46, pad: [50, 58, 62, 65], coro: [62, 65, 70] }, { g: 46, pad: [50, 58, 62, 65], coro: [62, 65, 70] },
  { g: 43, pad: [50, 55, 62, 67], coro: [62, 67, 70] }, { g: 43, pad: [50, 55, 62, 67], coro: [62, 67, 70] },
  { g: 45, pad: [49, 57, 64, 69], coro: [61, 64, 69] }, { g: 45, pad: [49, 57, 64, 69], coro: [61, 64, 69] },
];
function arranjoA(x: Mix, b: number) {
  if (b === 3) { perseguicao(x); return; }
  const g = GA, q = (c: number, s: number) => quando(g, c, s), beat = g.passo * 4, bar = beat * 4;
  // far: the low strings and a hum under them, a slow drum, the wire somewhere in the dark
  for (let c = 0; c < 8; c += 2) {
    toca(x, q(c, 0), bar * 2 - 0.2, [ACA[c].g - 12, ACA[c].g], 0.4 + 0.15 * b, CORDAS_GRAVES);
    toca(x, q(c, 0) + 0.2, bar * 2 - 0.4, [ACA[c].coro[0] - 12], 0.4 + 0.2 * b, CORO_O, -0.2);
    timpano(x, q(c, 0), ACA[c].g - 12, 0.3 + 0.2 * b);
  }
  for (let c = 0; c < 8; c++) taiko(x, x.solto(q(c, 0)), b === 0 ? 0.22 : 0.5, 0.85);
  arranhao(x, q(1, 8), 3.2, 0.4 + 0.1 * b); arranhao(x, q(5, 4), 3.6, 0.35 + 0.1 * b, 2300);
  if (b < 1) return;
  // near: cellos on the march (3+3+2), horns on the roots, the drum on 1 and 3
  for (let c = 0; c < 8; c++) {
    for (let e = 0; e < 8; e++) toca(x, x.solto(q(c, e * 2), 4), 0.12, [ACA[c].g + (e === 7 ? 12 : 0)], [1, 0.5, 0.55, 0.95, 0.5, 0.55, 0.9, 0.6][e] * (0.7 + 0.1 * b), CELLO_STAC, -0.3);
    taiko(x, x.solto(q(c, 8)), 0.5, 1.1, 0.3);
  }
  for (let c = 0; c < 8; c += 2) toca(x, q(c, 0) + 0.05, bar * 2 - 0.3, [ACA[c].g, ACA[c].g + 7], 0.5 + 0.1 * b, TROMPAS, 0.2);
  if (b < 2) return;
  // very near: the guitars come in muted on the march, kick on it, the backbeat, strings and choir on the chords, violins shaking up high
  for (let c = 0; c < 8; c++) {
    const r = ACA[c].g;
    for (let e = 0; e < 8; e++) {
      const acc = e === 0 || e === 3 || e === 6, t = x.solto(q(c, e * 2), 3);
      if (b === 2) toca(x, t, acc ? 0.2 : 0.11, [r, r + 7], acc ? 1 : 0.7, acc ? GUITARRA : ABAFADA);
      if (acc && b === 2) bumbo(x, t, 0.9);
      if (b === 2) chimbal(x, t, e % 2 ? 0.5 : 0.8);
    }
    if (b === 2) caixa(x, x.solto(q(c, 8)), 0.85);
    toca(x, q(c, 0), bar - 0.05, ACA[c].pad, 0.6, CORDAS);
  }
  for (let c = 0; c < 8; c += 2) {
    toca(x, q(c, 0) + 0.1, bar * 2 - 0.3, ACA[c].coro, 0.75, CORO_A);
    toca(x, q(c, 0), bar * 2, [ACA[c].coro[2] + 12, ACA[c].coro[2] + 13], 0.5, TREMOLO, 0.4);
  }
  bigorna(x, q(3, 12), 0.6, 400, -0.5); bigorna(x, q(7, 12), 0.7, 380, 0.5);
  subida(x, q(7, 0), q(8, 0), 0.6);
}

/**
 * The chase: not the march any more but a climb. The roots go up a half step every two bars (D, E♭, E, then F and F♯
 * a bar each) and drop back to D at the top of the loop; the guitars and the strings hammer sixteenths, the violins
 * shriek a half step, the brass stabs a cluster with the tritone off the beat, and under it all a tone that never stops
 * rising (a Shepard glissando). Everything gets louder bar by bar; the last two bars put the snare on every beat.
 */
const RAIZ_FUGA = [38, 38, 39, 39, 40, 40, 41, 42];
function perseguicao(x: Mix) {
  const g = GA, q = (c: number, s: number) => quando(g, c, s), bar = g.passo * 16;
  shepard(x, dur(g), 1);
  for (let c = 0; c < 8; c++) {
    const r = RAIZ_FUGA[c], cr = 0.72 + 0.04 * c;
    toca(x, q(c, 0), bar - 0.05, [r - 12, r], cr, CORDAS_GRAVES);
    for (let s = 0; s < 16; s++) {
      const t = x.solto(q(c, s), 3), acc = s % 3 === 0 && s < 15;   // accents in threes against the bar: 1, 4, 7, 10, 13
      toca(x, t, 0.1, acc ? [r, r + 7, r + 12] : [r, r + 7], (acc ? 1.05 : 0.75) * cr, acc ? GUITARRA : ABAFADA);
      toca(x, t, 0.1, [r - 12], 0.8 * cr, BAIXO);
      bumbo(x, t, (s % 4 === 0 ? 0.95 : 0.65) * cr);
      chimbal(x, t, s % 2 ? 0.5 : 0.85);
      toca(x, t, 0.09, [r + 36 + (s % 2)], (s % 4 === 0 ? 0.9 : 0.6) * cr, SPICCATO, 0.35);
      if (s % 2 === 0) toca(x, t, 0.1, [r + 12 + (s % 8 === 6 ? 1 : 0)], 0.8 * cr, CELLO_STAC, -0.3);
    }
    for (const bt of c >= 6 ? [0, 1, 2, 3] : [1, 3]) caixa(x, x.solto(q(c, bt * 4)), cr);
    taiko(x, q(c, 0), 0.95, 0.9, -0.4); taiko(x, q(c, 8), 0.85, 1.05, 0.4);
    timpano(x, q(c, 0), r - 12, 0.85 * cr);
    prato(x, q(c, 0), c % 2 ? 0.75 : 1);
    bigorna(x, q(c, 14), 0.8 * cr, 420 + 30 * c, c % 2 ? 0.6 : -0.6);
    for (const s of [2, 7, 10, 15]) toca(x, q(c, s) + 0.01, 0.16, [r + 12, r + 13, r + 18], 0.85 * cr, METAIS, s % 2 ? 0.3 : -0.3);
  }
  // a blow at every step up
  for (const c of [0, 2, 4, 6, 7]) toca(x, q(c, 0), c >= 6 ? bar * 0.9 : bar * 1.5, [RAIZ_FUGA[c] - 12, RAIZ_FUGA[c], RAIZ_FUGA[c] + 6], c === 0 ? 1 : 0.85, BRAAM);
  // choir and high strings held on a half step, climbing with the roots
  for (let c = 0; c < 8; c += 2) {
    const r = RAIZ_FUGA[c];
    toca(x, q(c, 0) + 0.05, bar * 2 - 0.15, [r + 24, r + 25, r + 31], 0.8 + 0.05 * c, CORO_A);
    toca(x, q(c, 0), bar * 2, [r + 38, r + 39], 0.55 + 0.06 * c, TREMOLO, 0.4);
  }
  arranhao(x, q(1, 8), 2.5, 0.6, 2600); arranhao(x, q(5, 8), 2.5, 0.7, 3000);
  for (let s = 8; s < 16; s++) taiko(x, q(7, s), 0.55 + s * 0.03, s % 2 ? 1.2 : 0.95, s % 2 ? 0.5 : -0.5);
  subida(x, q(6, 0), q(8, 0), 0.9);
}
/**
 * A tone that rises forever: one voice gliding up six octaves over six loops, fading in at the bottom and out at the
 * top, written round the loop six times over, so at any moment six octaves of it are rising together and the loop's
 * end is its start.
 */
export function shepard(x: Mix, L: number, vel: number) {
  const K = 6, f0 = 45;
  x.toca(0, 'shepard', K * L, 0.35, (l, r) => {
    const n = l.length, sr = x.sr; let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n; ph += TAU * f0 * 2 ** (K * u) / sr;
      const v = (Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph)) * Math.sin(Math.PI * u) ** 2 * 0.09 * vel;
      l[i] = v; r[i] = v * 0.97;
    }
  });
}

/** Seconds in one loop (all four sections are this long). */
export const DURACAO = dur(GA);
/** Section `band` (0 far … 3 chase). */
export function zelMusica(band: number): Musica {
  return (sr, rnd = Math.random) => {
    const x = new Mix(sr, Math.round(DURACAO * sr), rnd);
    arranjoA(x, clamp(Math.round(band), 0, 3));
    hall(x, band >= 3 ? 1.8 : 2.6);   // the chase drier: closer, harder
    return mestre(x, band >= 3 ? 0.44 : 0.3);   // the chase hits harder
  };
}
/** The name audio.terror plays it under (`own`; the section is added to it), and the built loops by name: `zelMusica0` … `zelMusica3`. */
export const MUSICA = 'zelMusica';
export const MUSICAS: Record<string, Musica> = Object.fromEntries([0, 1, 2, 3].map((b) => [MUSICA + b, zelMusica(b)]));
