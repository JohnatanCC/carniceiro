import { TERROR_BANDS } from './terror';
const NAMES = ['ambiente', 'perseguicao', 'terror', 'drip', 'exit_open', 'glass', 'growl', 'heal', 'hit', 'jumpscare', 'key', 'lock_break', 'lock_place', 'lock_struggle',
  'locker_burst', 'locker_shake', 'mstep', 'pallet_break', 'pallet_drop', 'pickup', 'roar1', 'roar2', 'scream1', 'scream2', 'scream3', 'search', 'skill_fail',
  'skill_good', 'skill_warn', 'step', 'vault'];
type Pos = [number, number, number];
/** everything the game plays goes through this gain (was 0.9: too loud) */
export const MASTER_VOLUME = 0.55;
interface Loop { src: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode }

/** All sound: positional effects, proximity-driven ambience and the chase track. Missing files are skipped. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private master!: GainNode;
  private amb: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private chase: Loop | null = null;
  private loops = new Map<string, Loop>();
  private terrorNow: { band: number; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private tension = 0;
  ready = false;

  async init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = MASTER_VOLUME; this.master.connect(ctx.destination);
    await Promise.all(NAMES.map(async (n) => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}audio/${n}.ogg`);
        if (!r.ok) return;
        this.buf.set(n, await ctx.decodeAudioData(await r.arrayBuffer()));
      } catch { /* som ausente: o jogo segue sem ele */ }
    }));
    // A Mão has no recorded sounds: build them here
    if (!this.buf.has('hand_scratch')) this.buf.set('hand_scratch', scratchBuffer(ctx));
    if (!this.buf.has('hand_grab')) this.buf.set('hand_grab', grabBuffer(ctx));
    // nor does the shotgun
    if (!this.buf.has('shotgun')) this.buf.set('shotgun', shotBuffer(ctx));
    if (!this.buf.has('gun_open')) this.buf.set('gun_open', clickBuffer(ctx, [0, 0.05], 900));
    if (!this.buf.has('gun_close')) this.buf.set('gun_close', clickBuffer(ctx, [0, 0.03, 0.09], 600));
    if (!this.buf.has('dry_fire')) this.buf.set('dry_fire', clickBuffer(ctx, [0], 1400));
    // nor does the Carniceiro's kill: the fall, the scissors, each stab
    if (!this.buf.has('baque')) this.buf.set('baque', fallBuffer(ctx));
    if (!this.buf.has('tesoura')) this.buf.set('tesoura', scissorsBuffer(ctx));
    if (!this.buf.has('golpe')) this.buf.set('golpe', stabBuffer(ctx));
    this.ready = true;
    this.startAmbient();
  }
  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }
  private startAmbient() {
    const ctx = this.ctx, b = this.buf.get('ambiente');
    if (!ctx || !b || this.amb) return;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.loopStart = 10; src.loopEnd = Math.min(70, b.duration);
    const gain = ctx.createGain(); gain.gain.value = 0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 300;
    src.connect(filter).connect(gain).connect(this.master); src.start();
    this.amb = { gain, filter };
  }
  setListener(p: Pos, f: Pos) {
    const ctx = this.ctx; if (!ctx) return;
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = p[0]; l.positionY.value = p[1]; l.positionZ.value = p[2];
      l.forwardX.value = f[0]; l.forwardY.value = f[1]; l.forwardZ.value = f[2]; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(p[0], p[1], p[2]); l.setOrientation(f[0], f[1], f[2], 0, 1, 0); }
  }
  private panner(pos: Pos): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2.5; p.rolloffFactor = 1.4; p.maxDistance = 70;
    p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2];
    return p;
  }
  play(name: string, pos?: Pos | null, vol = 1, rate = 1) {
    const ctx = this.ctx, b = this.buf.get(name);
    if (!ctx || !b || ctx.state !== 'running') return;
    const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol;
    if (pos) src.connect(g).connect(this.panner(pos)).connect(this.master); else src.connect(g).connect(this.master);
    src.start();
  }
  loop(key: string, name: string, pos: Pos | null, vol = 1) {
    const ctx = this.ctx, b = this.buf.get(name);
    if (!ctx || !b || this.loops.has(key)) return;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.4);
    let panner: PannerNode | undefined;
    if (pos) { panner = this.panner(pos); src.connect(gain).connect(panner).connect(this.master); } else src.connect(gain).connect(this.master);
    src.start(); this.loops.set(key, { src, gain, panner });
  }
  stopLoop(key: string, fade = 0.4) {
    const ctx = this.ctx, l = this.loops.get(key);
    if (!ctx || !l) return;
    this.loops.delete(key);
    l.gain.gain.cancelScheduledValues(ctx.currentTime); l.gain.gain.setValueAtTime(l.gain.gain.value, ctx.currentTime);
    l.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade); l.src.stop(ctx.currentTime + fade + 0.05);
  }
  stopAllLoops() { for (const k of [...this.loops.keys()]) this.stopLoop(k, 0.2); }
  /** 0 = Carniceiro far away, 1 = on top of the player. */
  setTension(t: number, dt: number) {
    const ctx = this.ctx; if (!ctx || !this.amb) return;
    this.tension += (t - this.tension) * Math.min(1, dt * 1.5);
    const duck = this.chase ? 0.25 : 1, k = this.tension;
    this.amb.gain.gain.value = (0.1 + 0.8 * k) * duck;
    this.amb.filter.frequency.value = 260 + 9000 * k * k;
  }
  /** The terror radius: a section of the terror track looping (see terror.ts), crossfading in 0.6 s; null fades it out. */
  terror(band: number | null) {
    const ctx = this.ctx, b = this.buf.get('terror');
    if (!ctx || !b || (this.terrorNow?.band ?? null) === band) return;
    const now = ctx.currentTime, old = this.terrorNow;
    if (old) { old.gain.gain.cancelScheduledValues(now); old.gain.gain.setValueAtTime(old.gain.gain.value, now); old.gain.gain.linearRampToValueAtTime(0, now + 0.6); old.src.stop(now + 0.7); }
    this.terrorNow = null;
    if (band === null) return;
    const s = TERROR_BANDS[band], src = ctx.createBufferSource();
    src.buffer = b; src.loop = true; src.loopStart = s.from; src.loopEnd = Math.min(s.to, b.duration);
    const gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(0.9, now + 0.6);
    src.connect(gain).connect(this.master); src.start(now, s.from);
    this.terrorNow = { band, src, gain };
  }
  chaseStart() {
    const ctx = this.ctx, b = this.buf.get('perseguicao');
    if (!ctx || !b) return;
    if (this.chase) return;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.loopStart = 10; src.loopEnd = Math.min(70, b.duration);
    const gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.12);
    src.connect(gain).connect(this.master); src.start();
    this.chase = { src, gain };
  }
  chaseEnd(fade = 3.5) {
    const ctx = this.ctx, c = this.chase;
    if (!ctx || !c) return;
    this.chase = null;
    c.gain.gain.cancelScheduledValues(ctx.currentTime); c.gain.gain.setValueAtTime(c.gain.gain.value, ctx.currentTime);
    c.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade); c.src.stop(ctx.currentTime + fade + 0.1);
  }
}

/** Nails on plaster: a few short bright bursts of noise. */
function scratchBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 0.9), sr), d = b.getChannelData(0);
  let last = 0;
  for (let k = 0; k < 6; k++) {
    const start = Math.floor(sr * (0.03 + k * 0.13 + Math.random() * 0.04)), len = Math.floor(sr * (0.04 + Math.random() * 0.05));
    for (let i = 0; i < len && start + i < d.length; i++) {
      const n = Math.random() * 2 - 1, hi = n - last; last = n; // differentiated noise: brighter, scratchier
      const env = Math.sin((Math.PI * i) / len) * (0.5 + 0.5 * Math.random());
      d[start + i] += hi * env * 0.35;
    }
  }
  return b;
}
/** Shotgun blast: a sharp crack over a low boom, with a noisy tail. */
function shotBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 1.4), sr), d = b.getChannelData(0);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = Math.random() * 2 - 1;
    lp += (n - lp) * 0.35; lp2 += (n - lp2) * 0.04;
    const crack = n * Math.exp(-t * 60);
    const body = lp * Math.exp(-t * 9) * 0.9;
    const boom = Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-t * 20)) * t) * Math.exp(-t * 6);
    const tail = lp2 * 3 * Math.exp(-t * 2.6);
    d[i] = Math.tanh((crack + body + boom * 0.9 + tail * 0.5) * 1.6) * 0.9;
  }
  return b;
}
/** Metal clicks at the given times (s), each a short ringing tick around `hz`. */
function clickBuffer(ctx: BaseAudioContext, at: number[], hz: number): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * (Math.max(...at) + 0.2)), sr), d = b.getChannelData(0);
  for (const a of at) {
    const s0 = Math.floor(a * sr), f = hz * (0.85 + Math.random() * 0.3);
    for (let i = 0; i < sr * 0.12 && s0 + i < d.length; i++) {
      const t = i / sr;
      d[s0 + i] += (Math.sin(2 * Math.PI * f * t) * 0.6 + (Math.random() * 2 - 1) * 0.5) * Math.exp(-t * 70) * 0.7;
    }
  }
  return b;
}
/** A body hitting the floor: a deep thud that drops in pitch, under a dull slap. */
function fallBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 0.9), sr), d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += ((Math.random() * 2 - 1) - lp) * 0.12;
    const thud = Math.sin(2 * Math.PI * (38 + 45 * Math.exp(-t * 18)) * t) * Math.exp(-t * 7);
    const slap = lp * 2.5 * Math.exp(-t * 22), second = t > 0.16 ? Math.sin(2 * Math.PI * 52 * (t - 0.16)) * Math.exp(-(t - 0.16) * 12) * 0.5 : 0;
    d[i] = Math.tanh((thud + slap + second) * 1.5) * 0.9;
  }
  return b;
}
/** Scissors snipping: pairs of thin metal ticks (the blades meet) over a short scrape, faster towards the end. */
function scissorsBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 0.95), sr), d = b.getChannelData(0);
  let last = 0;
  for (const a of [0.02, 0.2, 0.36, 0.5, 0.62, 0.72, 0.8]) {
    const s0 = Math.floor(a * sr), f = 3200 + Math.random() * 1800, len = Math.floor(sr * 0.07);
    for (let i = 0; i < len && s0 + i < d.length; i++) {
      const t = i / sr, n = Math.random() * 2 - 1, hi = n - last; last = n;
      const scrape = t < 0.035 ? hi * 0.25 * (t / 0.035) : 0;                                   // the blades slide…
      const tick = t >= 0.035 ? (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.52 * t)) * Math.exp(-(t - 0.035) * 140) * 0.5 : 0;  // …and meet
      d[s0 + i] += scrape + tick;
    }
  }
  return b;
}
/** A stab: a sharp crack, a short wet thud and a squelch. */
function stabBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 0.4), sr), d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = Math.random() * 2 - 1;
    lp += (n - lp) * 0.1;
    const crack = t < 0.012 ? n * (1 - t / 0.012) : 0;
    const thud = Math.sin(2 * Math.PI * (95 - 110 * t) * t) * Math.exp(-t * 20);
    const squelch = lp * 2.4 * Math.exp(-t * 11) * (0.55 + 0.45 * Math.sin(t * 95));
    d[i] = Math.max(-1, Math.min(1, crack * 0.8 + thud * 0.85 + squelch));
  }
  return b;
}
/** A thud, a wet squelch and a crack: the grab. */
function grabBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * 0.8), sr), d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const thud = Math.sin(2 * Math.PI * (70 - 30 * t) * t) * Math.exp(-t * 9);
    lp += ((Math.random() * 2 - 1) - lp) * 0.08;
    const squelch = lp * 2.2 * Math.exp(-t * 5) * (0.6 + 0.4 * Math.sin(t * 60));
    const crack = t < 0.03 ? (Math.random() * 2 - 1) * (1 - t / 0.03) : 0;
    d[i] = Math.max(-1, Math.min(1, thud * 0.8 + squelch + crack * 0.7));
  }
  return b;
}
