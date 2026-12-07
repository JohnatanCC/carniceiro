import { rng } from './sim/rng';

/**
 * The main menu's music, composed in code: one minute in D minor at 64 bpm (16 bars, loops without a seam).
 * A low drone, a slow organ-like pad (Dm · B♭maj7 · Gm6 · A7♭9sus, four bars each), a music box with echoes,
 * cold wind and, in the second half, a muffled heartbeat. While the far locker opens, `MenuMusic` warps it:
 * tape drag, saturation, a closing filter and a tremble.
 */
export const MUSIC_SECONDS = 60;
/** how loud the menu music plays (was 0.6: too loud) */
export const MUSIC_VOLUME = 0.36;
const BEAT = 60 / 64, BAR = BEAT * 4, PHRASE = BAR * 2;
const TAU = Math.PI * 2;
const sstep = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
/** the piece swells from the middle to near the end, then eases back down into the loop */
const build = (t: number) => 0.65 + 0.35 * sstep(24, 50, t) - 0.35 * sstep(54, 60, t);
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** a frequency that repeats a whole number of times in the loop: no seam at the wrap */
const loopHz = (f: number) => Math.round(f * MUSIC_SECONDS) / MUSIC_SECONDS;

const CHORDS = [[50, 53, 57, 64], [46, 50, 53, 57], [43, 46, 50, 52], [45, 50, 52, 58]]; // Dm(9) · B♭maj7 · Gm6 · A7♭9sus
/** music-box phrases, two bars each: [beat, midi note] */
const PHRASES: [number, number][][] = [
  [[0, 74], [1, 69], [1.5, 70], [2, 69], [3, 65], [4.5, 64], [6, 62]],
  [[0, 77], [1, 76], [2, 74], [3, 73], [4, 74], [6, 69]],
  [[0, 70], [1, 74], [1.5, 77], [2, 76], [3, 74], [5, 70], [6.5, 69]],
  [[0, 65], [1, 69], [2, 74], [4, 69], [5, 70], [6, 65]],
  [[0, 67], [1, 70], [2, 74], [2.5, 76], [3, 74], [4, 70], [6, 67]],
  [[0, 79], [1, 77], [2, 76], [3, 74], [4.5, 70], [6, 74]],
  [[0, 73], [1, 76], [2, 81], [3, 79], [4, 77], [5, 76], [6, 73]],
  [[0, 74], [0.5, 73], [1, 70], [2, 69], [4, 64], [5, 61], [6.5, 69]],
];

export interface Song { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; sampleRate: number }

export function composeMenuMusic(sr = 22050): Song {
  const n = MUSIC_SECONDS * sr, L = new Float32Array(n), R = new Float32Array(n);
  const wetL = new Float32Array(n), wetR = new Float32Array(n); // what goes to the reverb
  const at = (t: number) => ((Math.round(t * sr) % n) + n) % n;
  const R0 = rng(1313);

  // drone: D1 + A1 + D2, swelling slowly
  const dr = [[hz(26), 0.5], [hz(33), 0.32], [hz(38), 0.22]].map(([f, a]) => [loopHz(f), a]);
  for (let i = 0; i < n; i++) {
    const t = i / sr, swell = 0.65 + 0.35 * Math.sin((TAU * t) / 20);
    let v = 0;
    for (const [f, a] of dr) v += a * (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t + 0.6));
    v *= 0.16 * swell * build(t);
    L[i] += v; R[i] += v * 0.96;
  }

  // pad: each chord fades in over the end of the last one; two slightly detuned voices per note
  const PAD_FADE = 3, chordLen = MUSIC_SECONDS / 4;
  CHORDS.forEach((chord, c) => {
    const start = c * chordLen - PAD_FADE / 2, len = chordLen + PAD_FADE, m = Math.floor(len * sr);
    chord.forEach((note, k) => {
      const f = hz(note), pan = (k / (chord.length - 1)) * 0.8 - 0.4, ph = R0.next() * TAU;
      for (let j = 0; j < m; j++) {
        const tau = j / sr, e = Math.min(1, tau / PAD_FADE, (len - tau) / PAD_FADE), env = e * e * (3 - 2 * e);
        const i = at(start + tau);
        const v = (Math.sin(TAU * (f - 0.18) * tau + ph) + Math.sin(TAU * (f + 0.18) * tau) + 0.22 * Math.sin(TAU * 2 * f * tau + ph)) * env * 0.045 * build(i / sr);
        L[i] += v * (1 - pan); R[i] += v * (1 + pan); wetL[i] += v * 0.5; wetR[i] += v * 0.5;
      }
    });
  });

  // music box: inharmonic bell partials, louder and doubled an octave up in the second half
  const bell = (t0: number, midi: number, vol: number, pan: number) => {
    const f = hz(midi), m = Math.floor(3 * sr);
    for (let j = 0; j < m; j++) {
      const tau = j / sr, att = Math.min(1, tau / 0.003);
      const v = att * vol * (Math.sin(TAU * f * tau) * Math.exp(-tau * 2.2) + 0.35 * Math.sin(TAU * 2.76 * f * tau) * Math.exp(-tau * 5) + 0.12 * Math.sin(TAU * 5.4 * f * tau) * Math.exp(-tau * 9));
      const i = at(t0 + tau);
      L[i] += v * (1 - pan); R[i] += v * (1 + pan); wetL[i] += v * 0.9; wetR[i] += v * 0.9;
    }
  };
  PHRASES.forEach((ph, p) => ph.forEach(([b, note], k) => {
    const t0 = p * PHRASE + b * BEAT, late = p >= 4, pan = k % 2 ? 0.35 : -0.35;
    bell(t0, note, late ? 0.11 : 0.085, pan);
    if (late) bell(t0 + 0.01, note + 12, 0.03, -pan);
  }));

  // heartbeat in the second half: a muffled lub-dub every two beats, growing
  for (let t0 = MUSIC_SECONDS / 2; t0 < MUSIC_SECONDS - 0.5; t0 += BEAT * 2) {
    const grow = 0.6 + 0.4 * ((t0 - MUSIC_SECONDS / 2) / (MUSIC_SECONDS / 2));
    for (const [off, a] of [[0, 1], [0.28, 0.65]]) {
      const m = Math.floor(0.45 * sr);
      for (let j = 0; j < m; j++) {
        const tau = j / sr, v = Math.sin(TAU * (48 + 40 * Math.exp(-tau * 30)) * tau) * Math.exp(-tau * 9) * 0.32 * a * grow;
        const i = at(t0 + off + tau); L[i] += v; R[i] += v;
      }
    }
  }

  // wind: low-passed noise, run twice round the loop so the filter has no seam
  for (const [ch, seed] of [[L, 7], [R, 8]] as const) {
    const W = rng(seed), noise = new Float32Array(n);
    for (let i = 0; i < n; i++) noise[i] = W.next() * 2 - 1;
    const a = 1 - Math.exp((-TAU * 380) / sr), b = 1 - Math.exp((-TAU * 90) / sr);
    let y = 0, y2 = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      y += (noise[i] - y) * a; y2 += (y - y2) * b; // band of hiss
      if (pass === 1) { const t = i / sr; ch[i] += (y - y2) * 0.22 * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin((TAU * t) / 30 + seed))); }
    }
  }

  // echo on the music box (dotted eighth, bouncing between the sides) and a small room, both wrapping round the loop
  const echo = (src: Float32Array, dst: Float32Array, delay: number, g: number, taps: number) => {
    const d = Math.round(delay * sr);
    for (let k = 1; k <= taps; k++) { const gk = g ** k, off = d * k; for (let i = 0; i < n; i++) dst[i] += src[(i - off + n * taps) % n] * gk; }
  };
  const eL = new Float32Array(n), eR = new Float32Array(n);
  echo(wetL, eR, BEAT * 0.75, 0.42, 4); echo(wetR, eL, BEAT * 0.75 * 1.5, 0.3, 3);
  for (const [d, g] of [[0.113, 0.32], [0.167, 0.27], [0.241, 0.23], [0.317, 0.19], [0.419, 0.15]]) { echo(wetL, eL, d, g, 1); echo(wetR, eR, d * 1.07, g, 1); }
  for (let i = 0; i < n; i++) { L[i] += eL[i]; R[i] += eR[i]; }

  // soft-clip and level
  let peak = 0;
  for (const ch of [L, R]) for (let i = 0; i < n; i++) { ch[i] = Math.tanh(ch[i] * 1.3); peak = Math.max(peak, Math.abs(ch[i])); }
  const k = 0.82 / (peak || 1);
  for (const ch of [L, R]) for (let i = 0; i < n; i++) ch[i] *= k;
  return { left: L, right: R, sampleRate: sr };
}

/** How warped the music is (0..1) from the far locker: a little as the door creaks open, fully while he shows. */
export function distortionAmount(door: number, reveal: number, doorMax = 0.8): number {
  return Math.min(1, Math.max(reveal, 0.45 * Math.min(1, door / doorMax)));
}

/** Plays the menu music on a loop and warps it on demand. Needs a user gesture before start() (browser rule). */
export class MenuMusic {
  private ctx: AudioContext | null = null;
  private src: AudioBufferSourceNode | null = null;
  private out!: GainNode; private trem!: GainNode; private dry!: GainNode; private wet!: GainNode; private lp!: BiquadFilterNode;
  private x = 0; private t = 0; private stopTimer = 0; private song: Song | null = null;
  playing = false;

  /** Composes the music ahead of time (about half a second of work), so the first start() does not stall. */
  prepare() { if (!this.song) this.song = composeMenuMusic(); }

  start() {
    window.clearTimeout(this.stopTimer);
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return; }
      this.prepare();
      const ctx = this.ctx, song = this.song!;
      const buf = ctx.createBuffer(2, song.left.length, song.sampleRate);
      buf.copyToChannel(song.left, 0); buf.copyToChannel(song.right, 1);
      this.out = ctx.createGain(); this.out.gain.value = 0;
      this.trem = ctx.createGain(); this.dry = ctx.createGain(); this.wet = ctx.createGain(); this.wet.gain.value = 0;
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000;
      const shaper = ctx.createWaveShaper(); shaper.oversample = '4x';
      const curve = new Float32Array(1024); for (let i = 0; i < curve.length; i++) { const v = (i / (curve.length - 1)) * 2 - 1; curve[i] = Math.tanh(v * 9) / Math.tanh(9); }
      shaper.curve = curve;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      src.connect(this.lp); this.lp.connect(this.dry).connect(this.trem); this.lp.connect(shaper).connect(this.wet).connect(this.trem);
      this.trem.connect(this.out).connect(ctx.destination);
      src.start(); this.src = src;
    }
    const ctx = this.ctx; void ctx.resume();
    const g = this.out.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime); g.linearRampToValueAtTime(MUSIC_VOLUME, ctx.currentTime + 2.5);
    this.playing = true;
  }

  stop(fade = 1.5) {
    const ctx = this.ctx; if (!ctx || !this.playing) return;
    this.playing = false;
    const g = this.out.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime); g.linearRampToValueAtTime(0, ctx.currentTime + fade);
    this.stopTimer = window.setTimeout(() => { void ctx.suspend(); }, fade * 1000 + 100);
  }

  /** 0 = clean, 1 = fully warped; eased so it swells in and drains out. */
  setDistortion(target: number, dt: number) {
    if (!this.ctx || !this.src || !this.playing) return;
    this.t += dt;
    this.x += (target - this.x) * Math.min(1, dt * (target > this.x ? 1.6 : 0.8));
    const x = this.x, now = this.ctx.currentTime;
    this.src.playbackRate.setTargetAtTime(1 - 0.09 * x - 0.025 * x * Math.sin(this.t * 5.3), now, 0.03); // tape dragging and wobbling
    this.dry.gain.setTargetAtTime(1 - 0.6 * x, now, 0.05);
    this.wet.gain.setTargetAtTime(0.55 * x, now, 0.05);
    this.lp.frequency.setTargetAtTime(18000 - 16800 * Math.sqrt(x), now, 0.05);
    this.trem.gain.setTargetAtTime(1 - 0.35 * x * (0.5 + 0.5 * Math.sin(this.t * 11)), now, 0.02);
  }
}
