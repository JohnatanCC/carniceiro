const NAMES = ['ambiente', 'perseguicao', 'drip', 'exit_open', 'glass', 'growl', 'heal', 'hit', 'jumpscare', 'key', 'lock_break', 'lock_place', 'lock_struggle',
  'locker_burst', 'locker_shake', 'mstep', 'pallet_break', 'pallet_drop', 'pickup', 'roar1', 'roar2', 'scream1', 'scream2', 'scream3', 'search', 'skill_fail',
  'skill_good', 'skill_warn', 'step', 'vault'];
type Pos = [number, number, number];
interface Loop { src: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode }

/** All sound: positional effects, proximity-driven ambience and the chase track. Missing files are skipped. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private master!: GainNode;
  private amb: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private chase: Loop | null = null;
  private loops = new Map<string, Loop>();
  private tension = 0;
  ready = false;

  async init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
    await Promise.all(NAMES.map(async (n) => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}audio/${n}.ogg`);
        if (!r.ok) return;
        this.buf.set(n, await ctx.decodeAudioData(await r.arrayBuffer()));
      } catch { /* som ausente: o jogo segue sem ele */ }
    }));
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
