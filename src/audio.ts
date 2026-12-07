import { TERROR_BANDS } from './terror';
import { SFX, TAKES, LOOPS } from './sfx';
import { MUSICAS } from './musicas';
import { Vozes } from './audioMix';
const NAMES = ['ambiente', 'drip', 'exit_open', 'glass', 'growl', 'heal', 'hit', 'jumpscare', 'key', 'lock_break', 'lock_place', 'lock_struggle',
  'locker_burst', 'locker_shake', 'mstep', 'pallet_break', 'pallet_drop', 'pickup', 'roar1', 'roar2', 'scream1', 'scream2', 'scream3', 'search', 'skill_fail',
  'skill_good', 'skill_warn', 'step', 'vault'];
type Pos = [number, number, number];
/** the Retorcidos and the Lâmina (every sound named ret… or lam…): they were too loud against the rest */
export const RETORCIDO_VOLUME = 0.3;
/**
 * Sounds that came out harsh, softened: played quieter (`vol` times) and through a low-pass at `corte` Hz that takes
 * the scrape off the top. The Carniceiro's screams and roars, and his teleport (the growl as he goes, the locker
 * bursting open as he comes out).
 */
export const SUAVES: Record<string, { vol: number; corte: number }> = {
  roar1: { vol: 0.38, corte: 3200 }, roar2: { vol: 0.38, corte: 3200 }, scream1: { vol: 0.35, corte: 3000 }, scream3: { vol: 0.35, corte: 3000 },
  growl: { vol: 0.4, corte: 2600 }, locker_burst: { vol: 0.6, corte: 3800 },
};
/** everything the game plays goes through this gain (was 0.9: too loud) */
export const MASTER_VOLUME = 0.55;
/** how loud a nightmare's music plays (its gain): the chase section louder than the others */
export const MUSICA_VOLUME = 0.9, CHASE_VOLUME = 1.45;
/**
 * The end of the chain, after the master gain: the harsh top taken down a little, a gentle compressor that evens the
 * loud moments out, then a limiter, so sounds piling up (a scream over the chase over a blow) never clip.
 */
export const SAIDA = { agudos: { hz: 6500, db: -4 }, comp: { threshold: -20, knee: 18, ratio: 3.5, attack: 0.005, release: 0.3 }, limite: { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.12 } };
interface Loop { src: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode }

/** All sound: positional effects, proximity-driven ambience and the chase track. Missing files are skipped. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private master!: GainNode;
  private amb: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private chase: Loop | null = null;
  private loops = new Map<string, Loop>();
  /** the terror section playing; for a nightmare's own music, which music and when its loop began (to cross at the same point) */
  private terrorNow: { key: string; src: AudioBufferSourceNode; gain: GainNode; own?: string; t0: number; len: number } | null = null;
  private tension = 0;
  ready = false;

  async init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = MASTER_VOLUME;
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = SAIDA.agudos.hz; shelf.gain.value = SAIDA.agudos.db;
    const comp = (o: typeof SAIDA.comp) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = o.threshold; c.knee.value = o.knee; c.ratio.value = o.ratio; c.attack.value = o.attack; c.release.value = o.release; return c; };
    this.master.connect(shelf).connect(comp(SAIDA.comp)).connect(comp(SAIDA.limite)).connect(ctx.destination);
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
    // nor do the Carniceiro's gooey step and his kill (the fall, the scissors, each stab): sfx.ts, a few takes of each
    for (const [name, make] of Object.entries(SFX)) for (let k = 0; k < TAKES[name]; k++) {
      const d = make(ctx.sampleRate), b = ctx.createBuffer(1, d.length, ctx.sampleRate);
      b.getChannelData(0).set(d); this.buf.set(name + k, b);
    }
    this.ready = true;
    this.startAmbient();
    if (this.wantLoops) this.warm();
    for (const m of this.wantMusicas) this.warmMusica(m);
  }
  /**
   * A built loop (the Zelador's breath, his blade on the floor): made the first time it is asked for. His music
   * (zelMusica.ts) takes seconds to build, so it is only asked for here and comes later (undefined until then).
   */
  private built(name: string): AudioBuffer | undefined {
    const ctx = this.ctx, have = this.buf.get(name), make = LOOPS[name];
    if (have || !ctx) return have;
    if (MUSICAS[name]) { this.pedir(name); return undefined; }
    if (!make) return undefined;
    const d = make(ctx.sampleRate), b = ctx.createBuffer(1, d.length, ctx.sampleRate);
    b.getChannelData(0).set(d); this.buf.set(name, b);
    return b;
  }
  private worker: Worker | null | undefined;
  private pedidas = new Set<string>();
  /** builds a section of his music in a worker (in order of asking), or, with no workers, between frames here */
  private pedir(nome: string) {
    const ctx = this.ctx; if (!ctx || this.pedidas.has(nome)) return;
    this.pedidas.add(nome);
    if (this.worker === undefined) {
      try {
        this.worker = new Worker(new URL('./zelMusicaWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<{ nome: string; l: Float32Array; r: Float32Array }>) => this.guardar(e.data.nome, e.data.l, e.data.r);
      } catch { this.worker = null; }
    }
    if (this.worker) this.worker.postMessage({ nome, sr: ctx.sampleRate });
    else setTimeout(() => { const [l, r] = MUSICAS[nome](ctx.sampleRate); this.guardar(nome, l, r); }, 60 * this.pedidas.size);
  }
  private guardar(nome: string, l: Float32Array, r: Float32Array) {
    const c = this.ctx; if (!c) return;
    const b = c.createBuffer(2, l.length, c.sampleRate); b.getChannelData(0).set(l); b.getChannelData(1).set(r); this.buf.set(nome, b);
  }
  private wantLoops = false; private wantMusicas = new Set<string>();
  /**
   * A Zelador is in this game: builds his loops now, one at a time between frames, so none is built in the middle of a
   * chase, and his music `musica` (zelMusica.ts MUSICA), far to near, in the background.
   */
  warm(musica?: string) {
    this.wantLoops = true;
    if (musica) this.warmMusica(musica);
    if (!this.ready) return;
    Object.keys(LOOPS).forEach((name, k) => setTimeout(() => this.built(name), 60 * (k + 1)));
  }
  /** A nightmare with its own music (zelMusica.ts MUSICA, carnMusica.ts CARNE) is in this game: builds its sections, far to near, in the background. */
  warmMusica(musica: string) {
    this.wantMusicas.add(musica);
    if (this.ready) for (let b = 0; b < 4; b++) this.built(musica + b);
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
  /** `far`: a sound that carries (a scream): it falls off half as fast with distance */
  private panner(pos: Pos, far = false): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = far ? 5 : 2.5; p.rolloffFactor = far ? 1 : 1.4; p.maxDistance = 70;
    p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2];
    return p;
  }
  /** the monsters' voices: spaced out, varied, never the same take twice running (audioMix.ts) */
  private vozes = new Vozes();
  play(name: string, pos?: Pos | null, vol = 1, rate = 1, far = false) {
    const ctx = this.ctx, whole = this.buf.get(name);
    if (!ctx || ctx.state !== 'running' || (!whole && !this.buf.has(name + '0'))) return;
    const v = this.vozes.tocar(name, ctx.currentTime, whole ? 0 : TAKES[name] ?? 0);
    if (!v) return;   // the same voice just now: once is enough
    const b = whole ?? this.buf.get(name + Math.max(0, v.take));   // a built sound: one of its takes
    if (!b) return;
    vol *= v.vol; rate *= v.rate;
    const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol * (/^(ret|lam)[A-Z]/.test(name) ? RETORCIDO_VOLUME : 1);
    const head = this.suave(name, src, g);
    if (pos) head.connect(g).connect(this.panner(pos, far)).connect(this.master); else head.connect(g).connect(this.master);
    src.start();
  }
  /** a harsh sound (SUAVES): its source through the low-pass, and its gain turned down; others as they are */
  private suave(name: string, src: AudioBufferSourceNode, g?: GainNode): AudioNode {
    const s = SUAVES[name]; if (!s || !this.ctx) return src;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = s.corte; f.Q.value = 0.5;
    if (g) g.gain.value *= s.vol; return src.connect(f);
  }
  loop(key: string, name: string, pos: Pos | null, vol = 1) {
    const ctx = this.ctx;
    if (!ctx || this.loops.has(key)) return;
    const b = this.built(name);
    if (!b) return;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(vol * (SUAVES[name]?.vol ?? 1), ctx.currentTime + 0.4);
    const head = this.suave(name, src);   // its quieter level goes in the ramp above
    let panner: PannerNode | undefined;
    if (pos) { panner = this.panner(pos); head.connect(gain).connect(panner).connect(this.master); } else head.connect(gain).connect(this.master);
    src.start(); this.loops.set(key, { src, gain, panner });
  }
  stopLoop(key: string, fade = 0.4) {
    const ctx = this.ctx, l = this.loops.get(key);
    if (!ctx || !l) return;
    this.loops.delete(key);
    l.gain.gain.cancelScheduledValues(ctx.currentTime); l.gain.gain.setValueAtTime(l.gain.gain.value, ctx.currentTime);
    l.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade); l.src.stop(ctx.currentTime + fade + 0.05);
  }
  /** Moves a positional loop (its maker walks) and sets how loud it is. */
  moveLoop(key: string, pos: Pos, vol?: number) {
    const l = this.loops.get(key), ctx = this.ctx; if (!l || !ctx) return;
    if (l.panner) { l.panner.positionX.value = pos[0]; l.panner.positionY.value = pos[1]; l.panner.positionZ.value = pos[2]; }
    if (vol !== undefined) l.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.1);
  }
  stopAllLoops() { for (const k of [...this.loops.keys()]) this.stopLoop(k, 0.2); }
  /** 0 = Carniceiro far away, 1 = on top of the player. */
  setTension(t: number, dt: number) {
    const ctx = this.ctx; if (!ctx || !this.amb) return;
    this.tension += (t - this.tension) * Math.min(1, dt * 1.5);
    const duck = this.chase || this.terrorNow?.key.endsWith('3') ? 0.25 : 1, k = this.tension;   // under a chase the ambience gives way
    this.amb.gain.gain.value = (0.1 + 0.8 * k) * duck;
    this.amb.filter.frequency.value = 260 + 9000 * k * k;
  }
  /**
   * The terror radius: a section of the terror track looping (see terror.ts), crossfading in 0.6 s; null fades it out.
   * `own`: the nightmare has its own music, a built loop per section named `own + band` (the Zelador's: zelMusica.ts MUSICA).
   */
  terror(band: number | null, own?: string) {
    const ctx = this.ctx; if (!ctx) return;
    // a section of his own music still being built: the nearest one below it plays meanwhile
    let b: AudioBuffer | undefined, playing = band;
    if (band !== null && own) for (let k = band; k >= 0 && !b; k--) { b = this.built(own + k); playing = k; }
    else if (band !== null) b = this.buf.get('terror');
    if (band !== null && !b) return;
    const key = band === null ? null : `${own ?? ''}${playing}`;
    if ((this.terrorNow?.key ?? null) === key) return;
    const now = ctx.currentTime, old = this.terrorNow;
    if (old) { old.gain.gain.cancelScheduledValues(now); old.gain.gain.setValueAtTime(old.gain.gain.value, now); old.gain.gain.linearRampToValueAtTime(0, now + 0.6); old.src.stop(now + 0.7); }
    this.terrorNow = null;
    if (band === null || key === null || !b) return;
    const s = own ? { from: 0, to: b.duration } : TERROR_BANDS[band], src = ctx.createBufferSource();
    src.buffer = b; src.loop = true; src.loopStart = s.from; src.loopEnd = Math.min(s.to, b.duration);
    const gain = ctx.createGain(); gain.gain.value = 0; gain.gain.linearRampToValueAtTime(playing === 3 ? CHASE_VOLUME : MUSICA_VOLUME, now + 0.6);
    // his own sections are layers of one piece, all as long: the next one comes in where the last one was in the bar
    const at = own && old?.own === own && Math.abs(old.len - b.duration) < 1e-3 ? (((now - old.t0) % b.duration) + b.duration) % b.duration : s.from;
    src.connect(gain).connect(this.master); src.start(now, at);
    this.terrorNow = { key, src, gain, own, t0: now - (at - s.from), len: b.duration };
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
