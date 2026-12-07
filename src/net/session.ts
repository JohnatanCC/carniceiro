import type { Transport } from './transport';
import type { Dificuldade } from '../sim/dificuldade';
import { PROTOCOL_V, checkHello, type ToGuest, type ToHost } from './protocol';
import {
  newRoom, addMember, removeMember, addBot, removeBot, toggleSide, toggleKind, setReady, setSettings, tick, resolveSize, resolveKeys,
  type RoomState, type Settings, type Member,
} from './room';
import { Match, SIM_DT, applyWorld, modsOf, type Snap, type SnapPlayer, type WorldState } from '../sim/match';
import { RESULT_TIME } from '../sim/mrules';
import type { GameMap } from '../sim/map';
import type { SchoolSize } from '../sim/layout';
import type { Body } from '../sim/body';
import { type Input, type GameEvent, noInput } from '../sim/game';
import type { Side } from '../sim/side';
import { Predictor } from './predict';
import { Interp, type Pose } from './interp';
import { BotPesadelo, BotSonhador } from '../sim/bots';

export type Phase = 'sala' | 'partida' | 'resultado' | 'fim';
export interface View {
  me: Body; others: Map<string, Pose & { side: Side }>;
  /** this player's state as the host has it (null before the first snap) */
  meState: SnapPlayer | null;
  /** everyone's state as the host has it (positions are the raw ones: draw from `others`) */
  players: SnapPlayer[];
  world: WorldState | null;
}

/** a fixed step a hair short still counts, so frames of exactly SIM_DT never drift a step behind */
const EPS = 1e-9;
const SNAP_EVERY = 3, BATCH = 2;
const PRESSES = ['interactPressed', 'skillPressed', 'firePressed', 'reloadPressed'] as const;
const ALREADY_STARTED = 'A partida já começou';

/**
 * One browser's side of a room: the room while people gather, then the match. On the host the rules run here and
 * the result goes out to everyone; a guest sends what it wants and shows what the host says, predicting only its
 * own body.
 */
export class Session {
  room: RoomState | null = null;
  phase: Phase = 'sala';
  error: string | null = null;
  /** counts refusals, so a screen shows each one once */
  errorSeq = 0;
  seed: number | null = null;
  /** the school's size of the match in play (the same on the host and every guest) */
  size: SchoolSize | null = null;
  /** the difficulty of the match in play (the same on the host and every guest) */
  dificuldade: Dificuldade = 'normal';
  members: Member[] = [];
  /** everyone the match started with (who left stays here, by name, for the HUD and the result) */
  roster: Member[] = [];
  map: GameMap | null = null;
  /** host only */
  match: Match | null = null;
  /** the players the host's computer plays (host only) */
  private bots: (BotPesadelo | BotSonhador)[] = [];
  /** guest only */
  predictor: Predictor | null = null;
  readonly myId: string;
  private listeners: (() => void)[] = [];
  private interp = new Interp();
  private cur: Input | null = null;
  private seq = 0;
  private acc = 0;
  private steps = 0;
  private clock = 0;
  private batch: Input[] = [];
  private shown: string | null = null;
  /** the own body before the last fixed step, to draw it between steps */
  private prev: { x: number; y: number; z: number } | null = null;
  private changes = 0;
  /** events for this screen (sounds, messages) not taken yet */
  private sceneEvents: GameEvent[] = [];
  /** host: events not sent to the guests yet */
  private netEvents: GameEvent[] = [];
  /** guest: the last snap from the host */
  private last: Snap | null = null;
  private resultAt = 0;
  /** a skill check answer for the next input */
  private answer: { id: number; ok: boolean } | null = null;

  private constructor(private t: Transport, readonly isHost: boolean, private name: string) { this.myId = t.id; }

  static host(t: Transport, code: string, name: string): Session {
    const s = new Session(t, true, name);
    s.room = newRoom(code, t.id, name);
    t.onMessage((from, m) => s.fromGuest(from, m as ToHost));
    t.onLeave((id) => s.dropGuest(id));
    return s;
  }
  static guest(t: Transport, name: string, version = PROTOCOL_V): Session {
    const s = new Session(t, false, name);
    t.onMessage((_from, m) => s.fromHost(m as ToGuest));
    t.onClosed((why) => s.end(why));
    t.send(t.host, { t: 'hello', v: version, name } satisfies ToHost);
    return s;
  }

  /** A listener added after something already changed (a reply that beat the screen) is told once, right away. */
  onChange(fn: () => void): () => void {
    this.listeners.push(fn);
    if (this.changes) queueMicrotask(() => { if (this.listeners.includes(fn)) fn(); });
    return () => { this.listeners = this.listeners.filter((f) => f !== fn); };
  }
  private changed() { this.changes++; for (const f of this.listeners) f(); }
  private refuse(msg: string) { this.error = msg; this.errorSeq++; }

  // ---- actions ----
  toggleSide() { if (this.isHost) this.apply(toggleSide(this.room!, this.myId)); else this.toHost({ t: 'side' }); }
  /** the next kind of nightmare, for a member on that side */
  toggleKind() { if (this.isHost) this.apply(toggleKind(this.room!, this.myId)); else this.toHost({ t: 'kind' }); }
  /** the host adds a player its own computer plays, on that side */
  addBot(side: Side) { if (this.isHost) this.apply(addBot(this.room!, this.myId, side)); }
  /** the host takes a bot out of the room */
  removeBot(id: string) { if (this.isHost) this.apply(removeBot(this.room!, this.myId, id)); }
  /** the host changes which nightmare (or which dreamer) a bot plays */
  botKind(id: string) { if (this.isHost && this.room?.members.some((m) => m.id === id && m.bot)) this.apply(toggleKind(this.room, id)); }
  setReady(on: boolean) { if (this.isHost) this.apply(setReady(this.room!, this.myId, on)); else this.toHost({ t: 'ready', on }); }
  setSettings(p: Partial<Settings>) { if (this.isHost) this.apply(setSettings(this.room!, this.myId, p)); else this.toHost({ t: 'settings', ...p }); }
  /** The input held now; each fixed step takes it, and a press counts for one step only. */
  localInput(i: Input) {
    const prev = this.cur;
    this.cur = { ...i };
    if (prev) for (const k of PRESSES) this.cur[k] = this.cur[k] || prev[k];
  }
  /** The answer to a skill check this screen ran; it goes with the next input. */
  answerSkill(id: number, ok: boolean) { this.answer = { id, ok }; }
  /** The events since the last call, oldest first (each once). */
  takeEvents(): GameEvent[] { const e = this.sceneEvents; this.sceneEvents = []; return e; }
  /** Stop the held movement (the tab lost focus with a key down): stand still, keep the look. */
  release() { this.cur = { ...this.take(), mx: 0, mz: 0, run: false, sneak: false, interact: false }; }
  /** Leave the room (a guest), or close it for everyone (the host). */
  leave() {
    if (!this.isHost) this.toHost({ t: 'leave' });
    this.t.close();
    this.phase = 'fim'; this.changed();
  }

  advance(dt: number) {
    this.clock += dt;
    if (this.isHost && this.phase === 'sala' && this.room) {
      const r = tick(this.room, dt);
      this.room = r.s;
      if (r.start) this.startMatch();
      else if (this.countdownShown() !== this.shown) this.publishRoom();
    }
    if (this.isHost && this.phase === 'resultado' && this.clock - this.resultAt >= RESULT_TIME) { this.backToRoom(); return; }
    if (this.phase !== 'partida') return;
    this.acc += dt;
    while (this.acc >= SIM_DT - EPS) {
      this.acc -= SIM_DT;
      const i = this.take();
      this.seq++;
      const b = this.ownBody(); this.prev = b && { x: b.x, y: b.y, z: b.z };
      if (this.isHost) {
        const mt = this.match!;
        mt.push(this.myId, this.seq, [i]);
        for (const b of this.bots) mt.push(b.id, this.seq, [b.think(mt)]);
        mt.step();
        const ev = mt.drainEvents();
        this.sceneEvents.push(...ev); this.netEvents.push(...ev);
        if (++this.steps % SNAP_EVERY === 0 || mt.result) { this.t.broadcast({ t: 'snap', snap: mt.snap(this.netEvents) } satisfies ToGuest); this.netEvents = []; }
        if (mt.result) { this.phase = 'resultado'; this.resultAt = this.clock; this.changed(); return; }
      } else {
        this.predictor!.input(this.seq, i);
        this.batch.push(i);
        if (this.batch.length >= BATCH) { this.toHost({ t: 'input', seq: this.seq, inputs: this.batch }); this.batch = []; }
      }
    }
  }

  view(): View {
    const others = new Map<string, Pose & { side: Side }>();
    const sideOf = (id: string): Side => this.members.find((m) => m.id === id)?.side ?? 'sonhador';
    if (this.isHost) {
      const mt = this.match!, snap = mt.snap();
      for (const p of snap.players) if (p.id !== this.myId) others.set(p.id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, moving: p.moving, running: p.running, sneaking: p.sneaking, side: p.side });
      return { me: this.between(mt.players.get(this.myId)!.body), others, meState: snap.players.find((p) => p.id === this.myId) ?? null, players: snap.players, world: snap.world };
    }
    for (const [id, pose] of this.interp.sample(this.clock)) if (id !== this.myId) others.set(id, { ...pose, side: sideOf(id) });
    const l = this.last;
    return { me: this.between(this.predictor!.body), others, meState: l?.players.find((p) => p.id === this.myId) ?? null, players: l?.players ?? [], world: l?.world ?? null };
  }

  private ownBody() { return this.isHost ? this.match?.players.get(this.myId)?.body ?? null : this.predictor?.body ?? null; }
  /** The body drawn part way from its previous step to its current one, by how far the clock is into the next step. */
  private between(b: Body): Body {
    const p = this.prev;
    if (!p) return b;
    const k = Math.max(0, Math.min(1, this.acc / SIM_DT));
    return { ...b, x: p.x + (b.x - p.x) * k, y: p.y + (b.y - p.y) * k, z: p.z + (b.z - p.z) * k };
  }

  // ---- host ----
  private fromGuest(from: string, m: ToHost) {
    const room = this.room!;
    switch (m.t) {
      case 'hello': {
        const bad = checkHello(m) ?? (this.phase !== 'sala' ? ALREADY_STARTED : null);
        if (bad) { this.t.send(from, { t: 'erro', msg: bad } satisfies ToGuest); return; }
        if (room.members.some((x) => x.id === from)) return;
        const r = addMember(room, from, String(m.name).slice(0, 20) || 'Jogador');
        if (typeof r === 'string') { this.t.send(from, { t: 'erro', msg: r } satisfies ToGuest); return; }
        this.room = r; this.publishRoom(); return;
      }
      case 'side': return this.applyFor(from, toggleSide(room, from));
      case 'kind': return this.applyFor(from, toggleKind(room, from));
      case 'ready': return this.applyFor(from, setReady(room, from, !!m.on));
      case 'settings': { const p: Partial<Settings> = {}; if (m.size !== undefined) p.size = m.size; if (m.keys !== undefined) p.keys = m.keys; if (m.friendlyFire !== undefined) p.friendlyFire = !!m.friendlyFire; if (m.enemies !== undefined) p.enemies = !!m.enemies; if (m.dificuldade === 'normal' || m.dificuldade === 'pesadelo') p.dificuldade = m.dificuldade; return this.applyFor(from, setSettings(room, from, p)); }
      case 'input': if (this.match && Array.isArray(m.inputs)) this.match.push(from, m.seq, m.inputs as Input[]); return;
      case 'leave': return this.dropGuest(from);
    }
  }
  private dropGuest(id: string) {
    if (!this.room?.members.some((x) => x.id === id)) return;
    this.room = removeMember(this.room, id);
    this.members = this.members.filter((x) => x.id !== id);
    this.match?.remove(id);
    this.publishRoom();
  }
  private apply(r: RoomState | string) { this.applyFor(this.myId, r); }
  private applyFor(who: string, r: RoomState | string) {
    if (typeof r === 'string') {
      if (who === this.myId) { this.refuse(r); this.changed(); } else this.t.send(who, { t: 'erro', msg: r } satisfies ToGuest);
      return;
    }
    if (who === this.myId) this.error = null;
    if (this.phase !== 'sala' && who !== this.myId) return;
    this.room = r; this.publishRoom();
  }
  private countdownShown = () => (this.room?.countdown == null ? null : String(Math.ceil(this.room.countdown)));
  private publishRoom() {
    this.shown = this.countdownShown();
    this.t.broadcast({ t: 'room', state: this.room! } satisfies ToGuest);
    this.changed();
  }
  private startMatch() {
    const room = this.room!, d = room.members.filter((x) => x.side === 'sonhador').length;
    const settings = { size: resolveSize(room.settings, d), keys: resolveKeys(room.settings, d), friendlyFire: room.settings.friendlyFire, enemies: room.settings.enemies, dificuldade: room.settings.dificuldade };
    this.seed = Math.floor(Math.random() * 2 ** 31);
    this.members = room.members.map((x) => ({ ...x })); this.roster = this.members.map((x) => ({ ...x }));
    this.size = settings.size; this.dificuldade = settings.dificuldade;
    this.match = new Match(this.seed, this.members, { keys: settings.keys, friendlyFire: settings.friendlyFire, enemies: settings.enemies, size: settings.size, dificuldade: settings.dificuldade });
    this.sceneEvents = []; this.netEvents = []; this.steps = 0; this.prev = null;
    this.bots = this.members.filter((x) => x.bot).map((x) => (x.side === 'pesadelo' ? new BotPesadelo(x.id, Math.random) : new BotSonhador(x.id, Math.random)));
    this.map = this.match.map;
    this.phase = 'partida';
    this.t.lock?.();
    this.t.broadcast({ t: 'start', seed: this.seed, settings, members: this.members } satisfies ToGuest);
    this.changed();
  }

  /** After the result: the same room, nobody ready, ready for another match. */
  private backToRoom() {
    this.room = { ...this.room!, members: this.room!.members.map((x) => ({ ...x, ready: !!x.bot })), countdown: null };
    this.clearMatch();
    this.t.unlock?.();
    this.t.broadcast({ t: 'lobby', state: this.room } satisfies ToGuest);
    this.publishRoom();
  }
  private clearMatch() {
    this.match = null; this.bots = []; this.predictor = null; this.map = null; this.last = null; this.prev = null;
    this.phase = 'sala'; this.acc = 0; this.batch = []; this.answer = null; this.cur = null;
    this.interp = new Interp();
  }

  // ---- guest ----
  private toHost(m: ToHost) { this.t.send(this.t.host, m); }
  private fromHost(m: ToGuest) {
    switch (m.t) {
      case 'room':
        this.room = m.state;
        if (this.phase === 'partida' || this.phase === 'resultado') this.members = this.members.filter((x) => m.state.members.some((y) => y.id === x.id));
        this.error = null; this.changed(); return;
      case 'erro':
        this.refuse(m.msg);
        if (!this.room) { this.phase = 'fim'; this.t.close(); }
        this.changed(); return;
      case 'start': {
        this.seed = m.seed; this.members = m.members; this.roster = m.members.map((x) => ({ ...x }));
        // the same seed, members and settings give the same map and spawns the host has
        this.size = m.settings.size; this.dificuldade = m.settings.dificuldade ?? 'normal';
        const local = new Match(m.seed, m.members, { keys: m.settings.keys, friendlyFire: m.settings.friendlyFire, enemies: m.settings.enemies, size: m.settings.size, dificuldade: m.settings.dificuldade ?? 'normal' });
        const mine = local.players.get(this.myId)!;
        this.map = local.map;
        this.predictor = new Predictor(local.map, { ...mine.body }, modsOf(mine));
        this.sceneEvents = []; this.last = null;
        this.phase = 'partida'; this.acc = 0; this.changed(); return;
      }
      case 'snap': {
        if (this.phase !== 'partida') return;
        const s = m.snap as Snap;
        this.last = s;
        applyWorld(this.map!, s.world);
        this.sceneEvents.push(...s.events);
        this.interp.push(s, this.clock);
        const mine = s.players.find((p) => p.id === this.myId);
        if (mine) this.predictor!.reconcile(mine);
        if (s.world.result) { this.phase = 'resultado'; this.changed(); }
        return;
      }
      case 'lobby':
        this.room = m.state; this.clearMatch(); this.changed(); return;
    }
  }
  private end(why: string) {
    if (this.phase === 'fim') return;
    this.phase = 'fim'; this.error = why; this.changed();
  }
  private take(): Input {
    const i = { ...(this.cur ?? { ...noInput(), yaw: this.view0Yaw() }) };
    if (this.answer) { i.skillId = this.answer.id; i.skillOk = this.answer.ok; this.answer = null; }
    if (this.cur) { this.cur = { ...this.cur }; for (const k of PRESSES) this.cur[k] = false; }
    return i;
  }
  private view0Yaw(): number {
    if (this.isHost) return this.match?.players.get(this.myId)?.body.yaw ?? 0;
    return this.predictor?.body.yaw ?? 0;
  }
}

