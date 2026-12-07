import { type GameMap, buildMap, surface, levelOf, idx, W, H, FLOOR, B_NONE } from './map';
import { type Body, type Vault, stepBody, windowAhead, vaultWindow, canStand } from './body';
import { type Input, type GameEvent, noInput } from './game';
import type { Side } from './side';
import { Nav } from './nav';
import { rng, type Rng } from './rng';
import {
  newGun, newSkill, dropPallet as dropPalletRule, breakPallet, pushOffPallet, underPallet, palletVaultTarget, searchContainer,
  takeMedkit, stepGun, fireGun, shotDamageAt, SHOT_NOISE, mapCandidates, palletCandidates, pickFocus, type Cand,
} from './rules';
import type { Pallet } from './map';
import type { LayoutDef, SchoolSize } from './layout';
import {
  type SonState, type PesState, type MAction, type Hide, type Power, PES_SPEED, LUNGE_MUL, BOOST_MUL, BOOST_TIME, INVULN_TIME, SON_HP, CHANCES,
  RESPAWN_TIME, REVIVE_MUL, HEAL_RANGE, HOLD_LUNGE, LUNGE_MAX, SWING_TIME, PAUSE_HIT, PAUSE_MISS, HIT_RANGE, HIT_CONE,
  PES_VAULT, PES_BREAK, PALLET_STUN, HEAL_KIT, HEAL_HAND, SKILL_CHANCE_HEAL, SKILL_CHANCE_SEARCH, ALERT_TIME,
  SHOT_STUN, SHOT_STUN_RANGE, SCRATCH_GAP, SCRATCH_LIFE, KEY_DEPOSIT, EXIT_WINDOW, ESCAPE_RANGE, WIN_KILLS,
  HIDE_TIME, EXPOSE_TIME, LOCK_TIME, TELEPORT_TIME, POWER_CD, STEALTH_TIME, LOCKER_EXIT, LOCK_DELAY, OPEN_TIME, KILL_TIME, KILL_HITS,
} from './mrules';
import { RADIUS, SP_RUN, startVault } from './body';
import { type SonKind, sonDe, DENIS_SALTO, EMY_RECARGA, DOUGLAS_EXTRA, DOUGLAS_BUSCA } from './sonhadores';
import { MEDKIT_CHARGES } from './rules';
import { type Dificuldade, apagarLuzes } from './dificuldade';
import { SEARCH_TIME } from './game';
import { Hands } from './hands';
import { TwistedPack, TKINDS, maxHp, type Twisted, type TState } from './twisted';
import type { Hand, HandState } from './hands';
import type { Arena, Target } from './arena';
import { Wires, applyFences, newWireState, ZEL_SPEED, ZEL_DRAG, WIRE_SLOW, WIRE_SLOW_TIME, WIRE_GAP, WIRE_NOISE, BURST_CHARGES, BURST_GAP, BURST_RECHARGE, type PesKind, type WireState, wireBetween } from './zelador';
/** a skill check the client never answered is a fail this long after it started (warning + one turn + slack) */
export const SKILL_TIMEOUT = 2.3;

/**
 * A multiplayer match, as the host runs it: every player's body on the same map, moved one fixed step at a time
 * by the inputs that player sent. This first match is movement only: no AI, no interactions beyond vaulting.
 */
export const SIM_DT = 1 / 60;
/** the most made-up steps a player can owe (half a second); a longer stall is played out when the inputs come */
export const MAX_OWED = 30;
/** inputs a player may have waiting (0.1 s); more, after a stall of the host, are played as skipped so the delay does not last */
export const MAX_QUEUE = 6;
const PRESSES = ['interactPressed', 'skillPressed', 'firePressed', 'reloadPressed'] as const;

export interface MPlayer {
  id: string; side: Side; body: Body;
  /** highest input seq applied */
  ack: number;
  /** inputs waiting, the last of them numbered `qseq` */
  queue: Input[]; qseq: number;
  /** steps made up while the queue was empty: that many late inputs are skipped when they arrive */
  owed: number;
  last: Input;
  /** what the player is looking at, and the small clocks of a dreamer's step */
  aux: { focus: Cand | null; walk: number; glassCd: number; wireCd: number; pause: number; skillTimer: number; /** the Zelador's click for a burst, still held: it is not also a blow */ bladeFire?: boolean };
  /** a dreamer's life, keys and items; a nightmare's attack */
  son?: SonState; pes?: PesState;
}
/** What changes how a body moves this step. */
export interface Mods { speedMul: number; frozen: boolean; side: Side; /** a lunge: straight ahead whatever the keys */ forward?: boolean; /** how long a vault takes, against the usual (Denis: less) */ vaultMul?: number }
const FREE: Mods = { speedMul: 1, frozen: false, side: 'sonhador' };
export interface Dropped { id: number; x: number; y: number; z: number; n: number }
export interface MatchOpts {
  keys?: number; friendlyFire?: boolean;
  /** the school's enemies (A Mão, the Retorcidos); off unless asked (the room turns them on) */
  enemies?: boolean;
  /** off in tests that hold E for a set time */ skillChecks?: boolean;
  /** the school's size (the room resolves it from the dreamers); grande by default */
  size?: SchoolSize;
  /** another map instead of the school (tests) */
  layout?: LayoutDef;
  /** normal when absent; the Pesadelo: a nightmare's blow fells a dreamer outright, and most lights are dead (dificuldade.ts) */
  dificuldade?: Dificuldade }
/** the two doors count together: keys put in, keys needed, open (with seconds left) or shut with spikes */
export interface Doors { keys: number; need: number; open: boolean; timer: number | null; spikes: boolean }
export interface Result { dreamers: { id: string; outcome: 'fugiu' | 'caiu' | 'saiu' }[]; nightmareWins: boolean; kills: number }
export interface Alert { x: number; y: number; z: number; t: number }
export interface Scratch { x: number; y: number; z: number; yaw: number; t: number }
/** a dreamer's state as everyone sees it */
export interface SonSnap {
  /** who: their model, their perk */ quem: SonKind; /** Emy: seconds until silent again */ quiet: number;
  hp: number; chances: number; life: SonState['life']; respawn: number; keys: number; medkit: number;
  loaded: number; reserve: number; reloading: number; action: MAction | null; skill: SonState['skill']; aura: boolean;
  corpse: SonState['corpse'];
  /** in a locker (exposed: hidden long enough to show in the nightmare's locker view) */
  hide: { mode: Hide['mode']; locker: number; exposed: boolean } | null;
  caught: boolean;
  /** seconds left held by A Mão */
  held: number;
}
/** the nightmare's power as everyone sees it */
export type PowerSnap = Pick<Power, 'mode' | 'locker' | 't' | 'cooldown' | 'stealth'>;
const powerSnap = (w: Power): PowerSnap => ({ mode: w.mode, locker: w.locker, t: r2(w.t), cooldown: r2(w.cooldown), stealth: r2(w.stealth) });
export interface SnapPlayer {
  id: string; side: Side; x: number; y: number; z: number; yaw: number; moving: boolean; running: boolean; sneaking: boolean; vault: Vault | null; ack: number;
  /** how the body moves now (the guest's prediction uses it) */
  speedMul: number; frozen: boolean; forward: boolean; /** Denis vaults faster (absent: 1) */ vaultMul?: number;
  son?: SonSnap; pes?: { /** which nightmare (absent: the Carniceiro) */ kind?: PesKind; attack: PesState['attack']; stun: number; breaking: boolean; power: PowerSnap; /** the Zelador's blade and charges */ wire?: WireState };
  /** the text for what this player looks at */
  prompt: string | null;
}
/** The world as everyone must see it alike: one char per container/pallet, and the small lists. */
export interface WorldState {
  /** per container: '0' not searched, '1' searched */
  searched: string;
  /** per container: '-' nothing, 'k' key, 'm' medkit, 'l' lock */
  loot: string;
  /** per pallet: 'u' up, 'd' down, 'b' broken */
  pallets: string;
  /** per locker: '0' free, '1' locked, '2' its lock broken (cannot be locked again) */
  lockers: string;
  dropped: Dropped[]; doors: Doors; alerts: Alert[];
  /** the scratch marks packed flat, x, y, z, yaw, t each (rounded): they are most of a snap; read them with scratchList */
  scratches: number[];
  /** the Retorcidos packed flat, x, y, z, yaw, state, t, kind each; read them with twistedList */
  twisted: number[];
  /** the hands packed flat, x, z, level, wall (1) or floor (0), nx, nz, state, t each; read them with handList */
  hands: number[];
  /** the Zelador's wire on the floor and his fences, packed flat; read them with wireList and fenceList (zelador.ts) */
  wires?: number[]; fences?: number[];
  result: Result | null;
}
export interface Snap { t: number; players: SnapPlayer[]; world: WorldState; events: GameEvent[] }
const r2 = (v: number) => Math.round(v * 100) / 100, r1 = (v: number) => Math.round(v * 10) / 10;
/** The scratch marks of a world state. */
export function scratchList(w: Pick<WorldState, 'scratches'>): Scratch[] {
  const s = w.scratches, out: Scratch[] = [];
  for (let i = 0; i + 4 < s.length; i += 5) out.push({ x: s[i], y: s[i + 1], z: s[i + 2], yaw: s[i + 3], t: s[i + 4] });
  return out;
}
/** the order is the wire format: new states go at the end */
export const TSTATES: TState[] = ['asleep', 'waking', 'chase', 'recoil', 'dodge', 'windup', 'lunge', 'recover', 'down', 'rising', 'home', 'ceifar', 'flee', 'rest'];
const HSTATES: HandState[] = ['hidden', 'emerging', 'grab', 'retract', 'gone'];
/** The Retorcidos of a world state, as the view draws them. */
export function twistedList(w: Pick<WorldState, 'twisted'>): Twisted[] {
  const s = w.twisted ?? [], out: Twisted[] = [];
  for (let i = 0; i + 6 < s.length; i += 7) {
    const [x, y, z, yaw, st, t, kd] = s.slice(i, i + 7), state = TSTATES[st] ?? 'asleep', kind = TKINDS[kd] ?? 'retorcido';
    out.push({ id: i / 7, kind, x, y, z, yaw, hp: state === 'down' ? 0 : maxHp(kind), state, t, home: { x, y, z }, homeYaw: yaw, path: [], repath: 0, lost: 0, dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0, target: null });
  }
  return out;
}
/** The hands of a world state, as the view draws them. */
export function handList(w: Pick<WorldState, 'hands'>): Hand[] {
  const s = w.hands ?? [], out: Hand[] = [];
  for (let i = 0; i + 7 < s.length; i += 8) {
    const [x, z, level, wall, nx, nz, st, t] = s.slice(i, i + 8);
    out.push({ id: i / 8, spot: { level, x, z, mount: wall ? 'wall' : 'floor', nx, nz }, state: HSTATES[st] ?? 'hidden', t, lit: 0, scratch: 0, goneFor: 0, moveAfter: false, who: null });
  }
  return out;
}
const LOOT: Record<string, string> = { key: 'k', medkit: 'm', lock: 'l' };
const UNLOOT: Record<string, 'key' | 'medkit' | 'lock' | null> = { k: 'key', m: 'medkit', l: 'lock', '-': null };
/** Puts the host's world on a guest's map: containers searched and their loot, barricades down or broken (with their blocking). */
export function applyWorld(m: GameMap, w: WorldState): void {
  m.containers.forEach((c, k) => { c.searched = w.searched[k] === '1'; c.loot = UNLOOT[w.loot[k]] ?? null; });
  m.lockers.forEach((l, k) => { const c = w.lockers[k] ?? '0'; l.locked = c === '1'; l.lockUsed = c !== '0'; });
  m.pallets.forEach((pl, k) => {
    const st = w.pallets[k];
    if (st === 'd' && pl.state === 'up') dropPalletRule(m, pl);
    else if (st === 'b' && pl.state !== 'broken') { if (pl.state === 'up') dropPalletRule(m, pl); breakPallet(m, pl); }
  });
  applyFences(m, w);
}

/**
 * One fixed step of one player: walk, then vault the window ahead on a fresh interact press. A frozen body only
 * turns; a nightmare moves at its one fixed speed whatever the run/sneak keys say.
 */
export function stepPlayer(m: GameMap, b: Body, i: Input, mods: Mods = FREE): void {
  if (mods.frozen) { if (!b.vault) b.yaw = i.yaw; b.moving = false; b.running = false; if (b.vault) stepBody(m, b, i, SIM_DT); return; }
  const pes = mods.side === 'pesadelo';
  const inp = pes ? { ...i, sneak: false, run: true, ...(mods.forward ? { mx: 0, mz: 1 } : {}) } : i;
  stepBody(m, b, inp, SIM_DT, mods.speedMul);
  // a dreamer vaults with E (fast when running); a nightmare with Space, slowly
  if (b.vault || !(pes ? i.skillPressed : i.interactPressed)) return;
  const w = windowAhead(m, b);
  if (w) vaultWindow(m, b, w, pes ? false : i.run, pes ? PES_VAULT : undefined, mods.vaultMul ?? 1);
}
/** How this player's body moves this step. */
export function modsOf(p: MPlayer): Mods {
  if (p.pes) {
    const busy = p.pes.attack === 'golpe' || p.pes.attack === 'pausa' || p.pes.stun > 0 || !!p.pes.breaking || p.pes.power.mode !== 'livre';
    const lunge = p.pes.attack === 'investida';
    const base = p.pes.kind === 'zelador' ? (p.pes.wire?.down ? ZEL_DRAG : ZEL_SPEED) : PES_SPEED;
    return { side: 'pesadelo', frozen: busy, speedMul: base * (lunge ? LUNGE_MUL : 1), forward: lunge };
  }
  const s = p.son!;
  return { side: 'sonhador', frozen: s.life !== 'vivo' || !!s.hide || s.caught || s.held > 0, speedMul: (s.boost > 0 ? BOOST_MUL : 1) * (s.slow > 0 ? WIRE_SLOW : 1), vaultMul: s.quem === 'denis' ? DENIS_SALTO : 1 };
}

const held = (i: Input): Input => ({ ...i, interactPressed: false, skillPressed: false, firePressed: false, reloadPressed: false });

/**
 * `n` distinct free floor cells (no ramp, nothing standing there) on `near`'s floor, the nearest to it by walking
 * the grid; as cell centres.
 */
export function spawnPoints(m: GameMap, n: number, near: { x: number; z: number; y?: number }): { x: number; y: number; z: number }[] {
  const l = levelOf(near.y ?? 0);
  const free = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < W && cz < W && m.cells[l][idx(cx, cz)] === FLOOR && m.block[l][idx(cx, cz)] === B_NONE && !m.ramp[idx(cx, cz)];
  const out: { x: number; y: number; z: number }[] = [];
  const seen = new Uint8Array(W * W);
  const start: [number, number] = [Math.floor(near.x), Math.floor(near.z)];
  const q: [number, number][] = [start]; seen[idx(...start)] = 1;
  for (let k = 0; k < q.length && out.length < n; k++) {
    const [cx, cz] = q[k];
    if (free(cx, cz)) out.push({ x: cx + 0.5, y: surface(m, cx + 0.5, cz + 0.5, l * H) ?? l * H, z: cz + 0.5 });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= W || seen[idx(nx, nz)] || m.cells[l][idx(nx, nz)] !== FLOOR) continue;
      seen[idx(nx, nz)] = 1; q.push([nx, nz]);
    }
  }
  return out;
}

export class Match implements Arena {
  map: GameMap; nav: Nav; R: Rng; players = new Map<string, MPlayer>(); time = 0;
  readonly size: SchoolSize;
  /** keys lying on the floor (from final deaths and dreamers who left) */
  dropped: Dropped[] = [];
  /** dreamers eliminated for good */
  kills = 0;
  doors: Doors;
  /** set when the match is over; nothing moves after it */
  result: Result | null = null;
  friendlyFire: boolean;
  private events: GameEvent[] = [];
  private nextDrop = 1;
  /** loud noises the nightmares see for a moment */
  alerts: Alert[] = [];
  /** marks a running dreamer leaves behind (the nightmares see them) */
  scratches: Scratch[] = [];
  skillChecks: boolean;
  dificuldade: Dificuldade;
  private skillSeq = 0;
  /** the school's enemies (null: off) */
  hands: Hands | null = null; twisted: TwistedPack | null = null;
  /** the Zelador's wire: trail, bursts and fences */
  wires: Wires;
  onShot: Arena['onShot'] = null;
  constructor(seed: number, members: { id: string; side: Side; /** which nightmare (the Carniceiro unless said) */ kind?: PesKind; /** which dreamer (by the seat when not said) */ son?: SonKind }[], opts: MatchOpts = {}) {
    this.size = opts.size ?? 'grande';
    this.map = buildMap(seed, opts.layout, { keys: opts.keys ?? 3, locks: true, secondExit: true, size: this.size });
    this.dificuldade = opts.dificuldade ?? 'normal'; if (this.dificuldade === 'pesadelo') apagarLuzes(this.map.lamps);
    this.nav = new Nav(this.map); this.R = rng(seed * 31 + 7); this.wires = new Wires(this.map);
    this.doors = { keys: 0, need: opts.keys ?? 3, open: false, timer: null, spikes: false };
    this.friendlyFire = opts.friendlyFire ?? true; this.skillChecks = opts.skillChecks ?? true;
    const place = (side: Side, near: { x: number; y: number; z: number }) => {
      const list = members.filter((x) => x.side === side), at = spawnPoints(this.map, list.length, near);
      list.forEach((x, k) => {
        const s = at[k] ?? at[0] ?? near;
        const body: Body = { x: s.x, y: s.y, z: s.z, yaw: this.map.spawn.yaw, vault: null, moving: false, running: false, sneaking: false };
        const none: Input = { ...noInput(), yaw: body.yaw };
        const p: MPlayer = { id: x.id, side, body, ack: 0, queue: [], qseq: 0, owed: 0, last: none, aux: { focus: null, walk: 0, glassCd: 0, wireCd: 0, pause: 0, skillTimer: 0 } };
        if (side === 'sonhador') {
          const quem = sonDe(members, x.id), gun = newGun();
          if (quem === 'douglas') gun.reserve += DOUGLAS_EXTRA;
          p.son = { quem, quiet: 0, hp: SON_HP, chances: CHANCES, life: 'vivo', respawn: 0, corpse: null, inv: { keys: 0, locks: 0, medkit: quem === 'bianca' ? MEDKIT_CHARGES : 0, gun }, boost: 0, invuln: 0, action: null, skill: null, aura: false, hide: null, caught: false, held: 0, slow: 0 };
        }
        else p.pes = { kind: x.kind ?? 'carniceiro', ...(x.kind === 'zelador' ? { wire: newWireState() } : {}), attack: 'pronto', t: 0, stun: 0, pause: 0, breaking: null, power: { mode: 'livre', locker: -1, t: 0, cooldown: 0, stealth: 0, victim: null } };
        this.players.set(x.id, p);
      });
    };
    place('sonhador', this.map.spawn);
    if (opts.enemies) { this.hands = new Hands(this, rng(seed * 104729 + 71)); this.twisted = new TwistedPack(this, rng(seed * 15485863 + 29)); }
    place('pesadelo', this.map.monsterSpawn);
  }
  /** Inputs from a player; `seq` numbers the last of them. Ones already queued or applied are skipped. */
  push(id: string, seq: number, inputs: Input[]): void {
    const p = this.players.get(id);
    if (!p) return;
    const first = seq - inputs.length + 1;
    for (let k = 0; k < inputs.length; k++) if (first + k > p.qseq) { p.queue.push(inputs[k]); p.qseq = first + k; }
  }
  /**
   * One SIM_DT: each player takes one queued input, or, with none queued, repeats the last one held (presses do
   * not repeat) and owes it: the late input for that step is skipped, so a player never gets more steps than time.
   */
  step(): void {
    if (this.result) return;
    for (const p of this.players.values()) {
      // skipped inputs (owed, or too many waiting) still pass on their presses: a vault is never lost
      const carry: Partial<Input> = {};
      const skip = () => { const x = p.queue.shift()!; for (const k of PRESSES) if (x[k]) carry[k] = true; if (x.skillId) { carry.skillId = x.skillId; carry.skillOk = x.skillOk; } };
      // the newest input is never skipped: a player whose clock fell behind (a stall, a slow tab) and goes on at the
      // host's pace would otherwise owe for ever, and every input it sends would be thrown away (it could not move)
      while (p.owed > 0 && p.queue.length > 1) { skip(); p.owed--; }
      while (p.queue.length > MAX_QUEUE) skip();
      const next = p.queue.shift();
      if (!next && p.qseq > 0) p.owed = Math.min(p.owed + 1, MAX_OWED);
      const i = { ...(next ?? held(p.last)), ...carry };
      p.ack = p.qseq - p.queue.length;
      p.last = i;
      if (p.pes && !this.nightmarePower(p, i)) this.nightmareActs(p, i);
      const ox = p.body.x, oz = p.body.z, mods = modsOf(p), wasVault = !!p.body.vault;
      stepPlayer(this.map, p.body, i, mods);
      if (p.son?.life === 'vivo') { this.dreamerMoved(p, i, Math.hypot(p.body.x - ox, p.body.z - oz), wasVault); this.escape(p); }
      // a lunge that runs into something ends there
      if (p.pes?.attack === 'investida' && !p.body.vault && Math.hypot(p.body.x - ox, p.body.z - oz) < 0.3 * SP_RUN * mods.speedMul * SIM_DT) this.swing(p);
    }
    for (const p of this.players.values()) if (p.son?.life === 'vivo') this.dreamerActs(p, p.last);
    for (const p of this.players.values()) if (p.son) this.dreamerTimers(p);
    this.hands?.update(SIM_DT);
    this.twisted?.update(SIM_DT);
    this.wires.update(SIM_DT, (level, cx, cz, _owner, centre) => this.wireErupts(level, cx, cz, centre), [...this.players.values()].filter((p) => p.pes || p.son?.life === 'vivo').map((p) => p.body),
      [...this.players.values()].filter((p) => p.pes?.kind === 'zelador').map((p) => ({ id: p.id, x: p.body.x, y: p.body.y, z: p.body.z })));
    for (const a of this.alerts) a.t += SIM_DT;
    for (const c of this.scratches) c.t += SIM_DT;
    this.alerts = this.alerts.filter((a) => a.t < ALERT_TIME);
    this.scratches = this.scratches.filter((c) => c.t < SCRATCH_LIFE);
    this.doorClock();
    this.time += SIM_DT;
    this.result = this.over();
  }

  // ---- doors and the end ----
  /** The doors: where each is (the floor cell in front of its wall cell) and where to look to use it. */
  exits(): { x: number; z: number; fx: number; fz: number }[] {
    return [this.map.exit, this.map.exit2].filter((e) => !!e).map((e) => ({ x: e!.x, z: e!.z, fx: e!.x + (e!.cx + 0.5 - e!.x) * 0.4, fz: e!.z + (e!.cz + 0.5 - e!.z) * 0.4 }));
  }
  private escape(p: MPlayer) {
    const b = p.body;
    if (!this.doors.open || levelOf(b.y) !== 0) return;
    if (!this.exits().some((e) => Math.hypot(e.x - b.x, e.z - b.z) <= ESCAPE_RANGE)) return;
    this.cancel(p); p.son!.life = 'fugiu'; b.vault = null; b.moving = false;
    this.emit('escaped', { x: b.x, y: b.y, z: b.z, kind: p.id });
  }
  private doorClock() {
    const d = this.doors;
    if (!d.open || d.timer === null) return;
    d.timer = Math.max(0, d.timer - SIM_DT);
    if (d.timer > 0) return;
    d.open = false; d.spikes = true;
    for (const q of this.players.values()) if (q.son && (q.son.life === 'vivo' || q.son.life === 'morto')) q.son.aura = true;
    this.emit('spikes');
  }
  /** The result once nobody is left inside, or one side has nobody left in the match. */
  private over(): Result | null {
    const son = [...this.players.values()].filter((q) => q.son), present = son.filter((q) => q.son!.life !== 'saiu');
    const inside = son.filter((q) => q.son!.life === 'vivo' || q.son!.life === 'morto');
    const noNightmare = ![...this.players.values()].some((q) => q.pes);
    if (inside.length && present.length && !noNightmare) return null;
    const outcome = (l: string): 'fugiu' | 'caiu' | 'saiu' => (l === 'fora' ? 'caiu' : l === 'saiu' ? 'saiu' : 'fugiu');
    return {
      dreamers: son.map((q) => ({ id: q.id, outcome: outcome(q.son!.life) })),
      nightmareWins: !noNightmare && this.kills > 0 && this.kills >= Math.min(WIN_KILLS, present.length),
      kills: this.kills,
    };
  }
  /** The events since the last call (sounds, messages), oldest first. */
  drainEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }
  /** A noise the nightmares see for a moment; `loud` (its one-player radius) also wakes Retorcidos when it is loud enough. */
  alert(x: number, y: number, z: number, loud = 0) { this.alerts.push({ x, y, z, t: 0 }); this.emit('alert', { x, y, z }); if (loud) this.twisted?.hear({ x, y, z, radius: loud, kind: 'alert' }); }

  // ---- the arena the school's enemies see: the dreamers out in the open ----
  targets(): Target[] {
    const out: Target[] = [];
    for (const p of this.players.values()) {
      const s = p.son, b = p.body;
      if (!s || s.life !== 'vivo' || s.hide || s.caught) continue;
      out.push({ id: p.id, x: b.x, y: b.y, z: b.z, yaw: b.yaw, moving: b.moving, running: b.running, sneaking: b.sneaking, vault: b.vault, held: s.held, light: p.last.light, gun: s.inv.gun });
    }
    return out;
  }
  noise(x: number, z: number, y: number, radius: number) { if (radius >= 20) this.alert(x, y, z, radius); }
  hold(id: string, secs: number) {
    const p = this.players.get(id); if (!p?.son) return;
    this.cancel(p); p.son.held = secs; Object.assign(p.body, { moving: false, running: false });
  }
  /** bars a nightmare's blow takes: one, or all of them in the Pesadelo */
  get golpe() { return this.dificuldade === 'pesadelo' ? SON_HP : 1; }
  damage(id: string, n: number, from?: { x: number; z: number }) { this.hurt(id, n, from); }
  playing() { return !this.result; }
  emit(type: string, e: Omit<GameEvent, 'type'> = {}) { this.events.push({ type, ...e }); if (this.events.length > 400) this.events.splice(0, 200); }

  // ---- nightmares ----
  /**
   * The power, before the attack: aim at a locker and click to teleport (1.5 s), wait inside, teleport on, get out with
   * Space (the recharge and the quiet start then); E opens a locker up close; the capture. True while it holds the
   * nightmare (and while it aims: no attack then).
   */
  private nightmarePower(p: MPlayer, i: Input): boolean {
    const s = p.pes!, w = s.power, b = p.body, end = (t: number) => w.t >= t - 1e-6;
    const z = s.wire;
    if (z) { z.gap = Math.max(0, z.gap - SIM_DT); if (z.charges < BURST_CHARGES && (z.recharge += SIM_DT) >= BURST_RECHARGE - 1e-6) { z.charges++; z.recharge = 0; } if (z.charges >= BURST_CHARGES) z.recharge = 0; z.down = false; }
    if (w.mode === 'livre') { w.cooldown = Math.max(0, w.cooldown - SIM_DT); w.stealth = Math.max(0, w.stealth - SIM_DT); }
    switch (w.mode) {
      case 'livre': {
        if (s.stun > 0 || s.breaking || s.attack !== 'pronto' || b.vault) return false;
        if (i.interactPressed) { const l = this.lockerAhead(b); if (l) { w.mode = 'abrindo'; w.locker = l.id; w.t = 0; this.emit('lockerOpen', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5, kind: p.id }); return true; } }
        if (z) return this.dragBlade(p, i, z);
        if (i.aim < 0) return false;
        if (i.firePressed && w.cooldown <= 0) this.teleport(p, i.aim);
        return true;
      }
      case 'teleporte':
        w.t += SIM_DT;
        if (end(TELEPORT_TIME)) this.arrive(p);
        return true;
      case 'armario':
        w.t += SIM_DT;
        if (i.aim >= 0 && i.aim !== w.locker && i.firePressed) this.teleport(p, i.aim);
        else if (i.skillPressed) {
          w.mode = 'saindo'; w.t = 0;
          if (this.map.lockers[w.locker].locked) this.emit('lockStruggle', { id: w.locker, x: b.x, y: b.y, z: b.z, kind: p.id });
        }
        return true;
      case 'saindo': {
        w.t += SIM_DT;
        const l = this.map.lockers[w.locker];
        if (!end(LOCKER_EXIT + (l.locked ? LOCK_DELAY : 0))) return true;
        if (l.locked) { l.locked = false; this.emit('lockBreak', { id: l.id, x: b.x, y: b.y, z: b.z }); }
        this.emit('lockerBurst', { id: l.id, x: b.x, y: b.y, z: b.z, kind: p.id });
        Object.assign(w, { mode: 'livre', locker: -1, t: 0, cooldown: POWER_CD, stealth: STEALTH_TIME });
        return true;
      }
      case 'abrindo': {
        if (s.stun > 0) { Object.assign(w, { mode: 'livre', locker: -1, t: 0 }); return false; }
        w.t += SIM_DT;
        if (!end(OPEN_TIME)) return true;
        const q = this.hiderIn(w.locker);
        if (q) this.capture(p, q, w.locker); else Object.assign(w, { mode: 'livre', locker: -1, t: 0 });
        return true;
      }
      case 'matando': {
        const q = w.victim ? this.players.get(w.victim) : undefined;
        if (!q?.son || q.son.life !== 'vivo') { if (q?.son) q.son.caught = false; Object.assign(w, { mode: 'livre', locker: -1, t: 0, victim: null }); return true; }
        const was = w.t; w.t += SIM_DT;
        for (const h of KILL_HITS) if (was < h - 1e-6 && w.t >= h - 1e-6) this.emit('hit', { x: q.body.x, y: q.body.y, z: q.body.z, kind: q.id });
        if (!end(KILL_TIME)) return true;
        q.son.caught = false; this.die(q);
        Object.assign(w, { mode: 'livre', locker: -1, t: 0, victim: null, cooldown: POWER_CD });
        s.attack = 'pausa'; s.t = 0; s.pause = PAUSE_HIT;
        return true;
      }
    }
  }
  /**
   * The Zelador's power: holding the power button (the dreamers' heal: Q or the right button) puts the blade on the
   * floor, which strings the cell he walks on; the attack button then is the burst, if a charge is ready. True while the
   * blade is down (no swing then).
   */
  private dragBlade(p: MPlayer, i: Input, z: WireState): boolean {
    const b = p.body;
    if (!i.heal) return false;
    z.down = true;
    if (b.moving) this.wires.lay(levelOf(b.y), Math.floor(b.x), Math.floor(b.z));
    if (i.fire) p.aux.bladeFire = true;
    if (i.firePressed) {
      if (z.charges > 0 && z.gap <= 0) {
        z.charges--; z.gap = BURST_GAP;
        this.wires.start(p.id, levelOf(b.y), b.x, b.z, -Math.sin(b.yaw), -Math.cos(b.yaw));
        this.emit('wireBurst', { x: b.x, y: b.y, z: b.z, kind: p.id });
      } else this.emit('wireDry', { x: b.x, y: b.y, z: b.z, kind: p.id });
    }
    return true;
  }
  /** Red wire comes up in a cell: every living dreamer standing there is cut (a bar) and slowed. */
  private wireErupts(level: number, cx: number, cz: number, centre: boolean) {
    if (centre) this.emit('wireUp', { x: cx + 0.5, y: level * H, z: cz + 0.5 });   // one sound per metre, not per cell
    for (const q of this.players.values()) {
      const s = q.son, b = q.body;
      if (!s || s.life !== 'vivo' || s.hide || s.caught || levelOf(b.y) !== level || Math.floor(b.x) !== cx || Math.floor(b.z) !== cz) continue;
      const hp = s.hp; this.hurt(q.id, 1);
      if (s.life === 'vivo' && s.hp < hp) s.slow = WIRE_SLOW_TIME;
    }
  }
  /** Gone from here, on the way to locker `id` (if it exists and no other nightmare is in it or going to it). */
  private teleport(p: MPlayer, id: number) {
    if (!this.map.lockers[id]) return;
    for (const q of this.players.values()) if (q !== p && q.pes && q.pes.power.mode !== 'livre' && q.pes.power.locker === id) return;
    const w = p.pes!.power, b = p.body;
    this.emit('teleportOut', { id, x: b.x, y: b.y, z: b.z, kind: p.id });
    Object.assign(w, { mode: 'teleporte', locker: id, t: 0 });
    Object.assign(b, { vault: null, moving: false, running: false });
  }
  /** At the end of the transition: inside the locker (it shakes), or on the dreamer hiding there. */
  private arrive(p: MPlayer) {
    const w = p.pes!.power, at = this.lockerFront(w.locker), q = this.hiderIn(w.locker);
    Object.assign(p.body, { x: at.x, y: at.y, z: at.z, yaw: at.yaw });
    if (q) { this.capture(p, q, w.locker); return; }
    w.mode = 'armario'; w.t = 0;
    this.emit('lockerShake', { id: w.locker, x: at.x, y: at.y, z: at.z, kind: p.id });
  }
  /** The dreamer getting into or waiting in this locker. */
  private hiderIn(id: number): MPlayer | null {
    for (const q of this.players.values()) { const h = q.son?.life === 'vivo' ? q.son.hide : null; if (h && h.locker === id && h.mode !== 'saindo') return q; }
    return null;
  }
  /** The capture: the dreamer thrown out in front of the locker, both still, three blows, then death. */
  private capture(p: MPlayer, q: MPlayer, id: number) {
    const s = q.son!, at = this.lockerFront(id), l = this.map.lockers[id];
    this.cancel(q);
    s.hide = null; s.caught = true;
    const fx = at.x + l.dx * 0.8, fz = at.z + l.dz * 0.8, out = canStand(this.map, q.body, fx, fz);
    Object.assign(q.body, { x: out ? fx : at.x, y: at.y, z: out ? fz : at.z, yaw: at.yaw + Math.PI, vault: null, moving: false, running: false });
    Object.assign(p.body, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, vault: null, moving: false, running: false });
    Object.assign(p.pes!.power, { mode: 'matando', locker: id, t: 0, victim: q.id });
    this.emit('capture', { id, x: at.x, y: at.y, z: at.z, kind: q.id });
  }
  /** A locker in front of the nightmare, close enough to open (not a locked one). */
  private lockerAhead(b: Body) {
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    for (const l of this.map.lockers) {
      if (l.level !== levelOf(b.y) || l.locked) continue;
      const dx = l.cx + 0.5 - b.x, dz = l.cz + 0.5 - b.z, d = Math.hypot(dx, dz);
      if (d <= 1.7 && (dx * fx + dz * fz) / d > 0.5) return l;
    }
    return null;
  }
  /** The nightmare's attack (click: swing; hold: lunge, then swing), breaking a barricade with Space, a stun wearing off. */
  private nightmareActs(p: MPlayer, i: Input) {
    if (p.aux.bladeFire) { if (i.fire) i = { ...i, fire: false }; else p.aux.bladeFire = false; }
    const s = p.pes!, b = p.body;
    if (s.stun > 0) { s.stun = Math.max(0, s.stun - SIM_DT); s.attack = 'pronto'; s.t = 0; s.breaking = null; return; }
    if (s.breaking) {
      s.breaking.t += SIM_DT;
      const pl = this.map.pallets[s.breaking.id];
      if (pl.state !== 'down') s.breaking = null;
      else if (s.breaking.t >= PES_BREAK) { breakPallet(this.map, pl); s.breaking = null; this.emit('palletBreak', { id: pl.id, ...this.palletMid(pl) }); }
      return;
    }
    s.t += SIM_DT;
    switch (s.attack) {
      case 'pronto':
        if (i.skillPressed && !b.vault) { const pl = this.palletAhead(b); if (pl) { s.breaking = { id: pl.id, t: 0 }; this.emit('palletHit', { id: pl.id, x: b.x, y: b.y, z: b.z, kind: p.id }); return; } }
        if (i.fire && !b.vault) { s.attack = 'segurando'; s.t = 0; }
        break;
      case 'segurando':
        if (!i.fire) this.swing(p);
        else if (s.t >= HOLD_LUNGE) { s.attack = 'investida'; s.t = 0; this.emit('lunge', { x: b.x, y: b.y, z: b.z, kind: p.id }); }
        break;
      case 'investida': if (!i.fire || s.t >= LUNGE_MAX) this.swing(p); break;
      case 'golpe': if (s.t >= SWING_TIME) { s.attack = 'pausa'; s.t = 0; } break;
      case 'pausa': if (s.t >= s.pause) { s.attack = 'pronto'; s.t = 0; } break;
    }
  }
  /** The swing: the nearest living dreamer in reach, in front and in sight takes a bar. */
  private swing(p: MPlayer) {
    const s = p.pes!, b = p.body, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    s.attack = 'golpe'; s.t = 0;
    let hit: MPlayer | null = null, bd = HIT_RANGE;
    for (const q of this.players.values()) {
      if (q.son?.life !== 'vivo' || q.son.hide || Math.abs(q.body.y - b.y) > 1) continue;
      const dx = q.body.x - b.x, dz = q.body.z - b.z, d = Math.hypot(dx, dz);
      if (d > bd || (d > 0.5 && (dx * fx + dz * fz) / d < Math.cos(HIT_CONE))) continue;
      if (!this.nav.los({ x: b.x, y: b.y + 1, z: b.z }, { x: q.body.x, y: q.body.y + 1, z: q.body.z })) continue;
      if (wireBetween(this.map, levelOf(b.y), b.x, b.z, q.body.x, q.body.z)) continue;
      hit = q; bd = d;
    }
    this.emit('swing', { x: b.x, y: b.y, z: b.z, kind: p.id });
    if (hit) this.hurt(hit.id, this.golpe, b);
    s.pause = hit ? PAUSE_HIT : PAUSE_MISS;
  }
  private palletAhead(b: Body): Pallet | null {
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    for (const pl of this.map.pallets) {
      if (pl.state !== 'down' || pl.level !== levelOf(b.y)) continue;
      for (const [cx, cz] of pl.cells) {
        const dx = cx + 0.5 - b.x, dz = cz + 0.5 - b.z, d = Math.hypot(dx, dz);
        if (d <= 1.2 && (d < 0.3 || (dx * fx + dz * fz) / d > 0.3)) return pl;
      }
    }
    return null;
  }
  private palletMid(pl: Pallet) { const mid = pl.cells[1] ?? pl.cells[0]; return { x: mid[0] + 0.5, y: pl.level * H, z: mid[1] + 0.5 }; }
  /** A barricade falls: bodies on it are pushed off, and a nightmare under it is stunned. */
  dropPallet(pl: Pallet) {
    dropPalletRule(this.map, pl);
    for (const q of this.players.values()) {
      if (q.son && q.son.life !== 'vivo') continue;
      const under = q.pes && underPallet(pl, q.body);
      pushOffPallet(pl, q.body, RADIUS);
      if (under) { q.pes!.stun = PALLET_STUN; q.pes!.attack = 'pronto'; q.pes!.breaking = null; q.body.vault = null; this.emit('stun', { x: q.body.x, y: q.body.y, z: q.body.z, kind: q.id }); }
    }
    this.emit('palletDrop', { id: pl.id, ...this.palletMid(pl) });
  }

  // ---- dreamers ----
  /** `n` bars off a living dreamer (not while just hit); the last bar kills. */
  hurt(id: string, n: number, from?: { x: number; z: number }): void {
    const p = this.players.get(id), s = p?.son;
    if (!p || !s || s.life !== 'vivo' || s.invuln > 0) return;
    s.hp = Math.max(0, s.hp - n);
    if (s.hp === 0) { this.die(p); return; }
    s.boost = BOOST_TIME; s.invuln = INVULN_TIME;
    void from; this.emit('hit', { x: p.body.x, y: p.body.y, z: p.body.z, kind: id });
  }
  private die(p: MPlayer) {
    const s = p.son!, b = p.body;
    this.cancel(p);
    for (const q of this.players.values()) if (q.son?.action && q.son.action.target === p.id) this.cancel(q);
    b.vault = null; b.moving = false; b.running = false; s.hide = null; s.caught = false; s.held = 0;
    s.corpse = { x: b.x, y: b.y, z: b.z };
    if (s.chances > 0 && !this.doors.spikes) { s.life = 'morto'; s.respawn = RESPAWN_TIME; s.chances--; }
    else { s.life = 'fora'; this.kills++; this.dropKeys(p); }
    this.emit('death', { x: b.x, y: b.y, z: b.z, kind: p.id });
  }
  /** The keys a dreamer carries fall where they are (or lie). */
  dropKeys(p: MPlayer) {
    const s = p.son!, at = s.corpse ?? p.body;
    if (s.inv.keys > 0) this.dropped.push({ id: this.nextDrop++, x: at.x, y: at.y, z: at.z, n: s.inv.keys });
    s.inv.keys = 0;
  }
  private cancel(p: MPlayer) { if (p.son) { p.son.action = null; p.son.skill = null; } }
  /** Emy's silence, spent on a noise it covers: true (and then 20 s until it is back) when it is there to spend. */
  private silent(p: MPlayer): boolean {
    const s = p.son; if (!s || s.quem !== 'emy' || s.quiet > 0) return false;
    s.quiet = EMY_RECARGA; return true;
  }
  /** A dreamer's vault just started: heard (and, running, an alert) unless Emy's silence covers it. */
  private vaulted(p: MPlayer) {
    const b = p.body, loud = !!b.vault?.fast;
    if (loud && this.silent(p)) { this.emit('vault', { x: b.x, y: b.y, z: b.z, kind: 'silencio' }); return; }
    this.emit('vault', { x: b.x, y: b.y, z: b.z }); if (loud) this.alert(b.x, b.y, b.z);
  }
  /** A dreamer finished searching a container: its loot, a shell (Douglas: 1 to 3), and the sound. */
  searched(id: string, cid: number) {
    const p = this.players.get(id), s = p?.son, c = this.map.containers[cid]; if (!p || !s || !c) return;
    const got = searchContainer(c, s.inv);
    if (s.quem === 'douglas') s.inv.gun.reserve += this.R.int(DOUGLAS_BUSCA);
    this.emit('pickup', { kind: got, id: c.id, x: p.body.x, y: p.body.y, z: p.body.z });
  }
  /** After a living dreamer's body moved: glass underfoot, scratches when running, a fast vault just started. */
  private dreamerMoved(p: MPlayer, i: Input, moved: number, wasVault: boolean) {
    const b = p.body, a = p.aux;
    a.glassCd = Math.max(0, a.glassCd - SIM_DT); a.wireCd = Math.max(0, a.wireCd - SIM_DT);
    p.son!.quiet = Math.max(0, p.son!.quiet - SIM_DT);
    if (!wasVault && b.vault) { this.cancel(p); this.vaulted(p); }
    if (!b.moving || b.vault) return;
    const cell = idx(Math.floor(b.x), Math.floor(b.z));
    if (!i.sneak && a.glassCd <= 0 && this.map.glass[levelOf(b.y)][cell] && !this.map.ramp[cell]) { a.glassCd = 1.2; if (!this.silent(p)) { this.emit('glass', { x: b.x, y: b.y, z: b.z }); this.alert(b.x, b.y, b.z, 28); } }
    // the Zelador's wire: as the glass, but it also catches at the legs
    if (!i.sneak && a.wireCd <= 0 && this.wires.at(levelOf(b.y), Math.floor(b.x), Math.floor(b.z))) { a.wireCd = WIRE_GAP; p.son!.slow = WIRE_SLOW_TIME; this.emit('wire', { x: b.x, y: b.y, z: b.z, kind: p.id }); this.alert(b.x, b.y, b.z, WIRE_NOISE); }
    if (!b.running) return;
    a.walk += moved;
    while (a.walk >= SCRATCH_GAP) {
      a.walk -= SCRATCH_GAP;
      const side = this.R.range(-0.4, 0.4);
      this.scratches.push({ x: b.x + Math.cos(b.yaw) * side, y: b.y, z: b.z - Math.sin(b.yaw) * side, yaw: this.R.range(0, Math.PI * 2), t: 0 });
    }
  }
  /** What a living dreamer can use now, among the map's things, keys on the floor, hurt teammates and teammates' bodies. */
  private dreamerFocus(p: MPlayer): Cand | null {
    const b = p.body, m = this.map, cands: Cand[] = [...mapCandidates(m, b, true), ...palletCandidates(m, b)];
    for (const d of this.dropped) if (Math.abs(d.y - b.y) < 1) cands.push({ type: 'keys', id: d.id, x: d.x, z: d.z, range: 1.7 });
    if (levelOf(b.y) === 0 && !this.doors.open && !this.doors.spikes) this.exits().forEach((e, k) => cands.push({ type: 'door', id: k, x: e.fx, z: e.fz, range: 1.8 }));
    for (const q of this.players.values()) {
      const s = q.son;
      if (!s || q === p) continue;
      if (s.life === 'vivo' && !s.hide && s.hp < SON_HP && Math.abs(q.body.y - b.y) < 1) cands.push({ type: 'mate', id: q.id, x: q.body.x, z: q.body.z, range: HEAL_RANGE });
      if (s.life === 'morto' && s.corpse && Math.abs(s.corpse.y - b.y) < 1) cands.push({ type: 'corpse', id: q.id, x: s.corpse.x, z: s.corpse.z, range: HEAL_RANGE });
    }
    return pickFocus(b, cands);
  }
  /** The text shown for what the player is looking at. */
  promptOf(id: string): string | null {
    const p = this.players.get(id), f = p?.aux.focus;
    if (!p || !f || p.son?.hide) return null;
    const m = this.map;
    switch (f.type) {
      case 'container': { const c = m.containers[f.id as number]; return c.searched ? '[E] Pegar kit médico' : c.kind === 'gaveta' ? '[E] Procurar na gaveta' : '[E] Procurar no armário'; }
      case 'pallet': return m.pallets[f.id as number].state === 'up' ? '[E] Derrubar barricada' : '[E] Pular barricada';
      case 'window': return '[E] Pular janela';
      case 'locker': {
        const l = m.lockers[f.id as number];
        if (l.locked) return 'Armário trancado';
        if (this.lockerHolder(l.id) === 'sonhador') return 'Armário ocupado';
        return p.son!.inv.locks > 0 && !l.lockUsed ? '[E] Esconder-se · segure [Q] para trancar' : '[E] Esconder-se';
      }
      case 'keys': return '[E] Pegar as chaves';
      case 'mate': return p.son!.inv.medkit > 0 ? '[E] Curar (kit médico)' : '[E] Curar';
      case 'corpse': return '[E] Ajudar a renascer';
      case 'door': return p.son!.inv.keys > 0 ? `[E] Colocar chave (${this.doors.keys}/${this.doors.need})` : `Porta trancada — chaves ${this.doors.keys}/${this.doors.need}`;
      default: return null;
    }
  }
  /** What a living dreamer does this step: the gun, a press on what it looks at, an action held, a skill check. */
  private dreamerActs(p: MPlayer, i: Input) {
    const s = p.son!, b = p.body, a = p.aux, m = this.map;
    a.pause = Math.max(0, a.pause - SIM_DT);
    if (s.hide) { a.focus = null; this.hiding(p, i); return; }
    if (s.caught) { a.focus = null; return; }
    if (s.held > 0) { a.focus = null; return; }
    this.dreamerGun(p, i);
    if (b.vault) { a.focus = null; return; }
    if (s.action && s.action.kind !== 'revive' && Math.hypot(i.mx, i.mz) > 0.1) this.cancel(p);
    const f = a.focus = this.dreamerFocus(p);
    if (f && i.interactPressed) {
      if (f.type === 'pallet') {
        const pl = m.pallets[f.id as number];
        if (pl.state === 'up') { this.cancel(p); this.dropPallet(pl); const mid = this.palletMid(pl); this.alert(mid.x, mid.y, mid.z); return; }
        const t = palletVaultTarget(pl, b);
        if (startVault(m, b, t.x, t.z, i.run, undefined, modsOf(p).vaultMul)) { this.cancel(p); this.vaulted(p); }
        return;
      }
      if (f.type === 'container') { const c = m.containers[f.id as number]; if (c.searched && c.loot === 'medkit') { if (takeMedkit(c, s.inv)) this.emit('pickup', { kind: 'medkit', id: c.id }); return; } }
      if (f.type === 'locker') { this.tryHide(p, f.id as number); return; }
      if (f.type === 'keys') {
        const k = this.dropped.findIndex((d) => d.id === f.id);
        if (k >= 0) { s.inv.keys += this.dropped[k].n; this.dropped.splice(k, 1); this.emit('pickup', { kind: 'key', x: b.x, y: b.y, z: b.z }); }
        return;
      }
    }
    const hold: Omit<MAction, 'progress'> | null = !f || !i.interact ? null
      : f.type === 'container' && !m.containers[f.id as number].searched ? { kind: 'search', target: f.id }
      : f.type === 'mate' ? { kind: 'heal', target: f.id }
      : f.type === 'corpse' ? { kind: 'revive', target: f.id }
      : f.type === 'door' && s.inv.keys > 0 ? { kind: 'deposit', target: f.id } : null;
    const lk = f?.type === 'locker' ? m.lockers[f.id as number] : null;
    const lock = !hold && lk && i.heal && s.inv.locks > 0 && !lk.lockUsed && !this.lockerHolder(lk.id) ? { kind: 'lock' as const, target: lk.id } : null;
    const self = !hold && !lock && !lk && i.heal && !b.moving && s.inv.medkit > 0 && s.hp < SON_HP ? { kind: 'heal' as const, target: p.id } : null;
    const want = hold ?? lock ?? self;
    if (!want) { if (s.action) this.cancel(p); return; }
    if (!s.action || s.action.kind !== want.kind || s.action.target !== want.target) {
      this.cancel(p); s.action = { ...want, progress: 0 };
      if (want.kind === 'search') this.emit('search', { x: f!.x, y: b.y, z: f!.z });
    }
    const act = s.action;
    if (act.kind === 'search') {
      if (a.pause <= 0) act.progress += SIM_DT / SEARCH_TIME;
      if (act.progress >= 1) {
        this.cancel(p); this.searched(p.id, act.target as number);
        return;
      }
    } else if (act.kind === 'lock') {
      act.progress += SIM_DT / LOCK_TIME;
      if (act.progress >= 1) {
        const l = m.lockers[act.target as number];
        l.locked = true; l.lockUsed = true; s.inv.locks--;
        this.cancel(p); this.emit('lockPlace', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5, kind: p.id });
        return;
      }
    } else if (act.kind === 'deposit') {
      act.progress += SIM_DT / KEY_DEPOSIT;
      if (act.progress >= 1) {
        s.inv.keys--; this.doors.keys++; act.progress = 0;
        this.emit('keyIn', { id: act.target as number, kind: p.id });
        if (this.doors.keys >= this.doors.need) { this.doors.open = true; this.doors.timer = EXIT_WINDOW; this.emit('exitOpen'); }
        if (this.doors.open || s.inv.keys <= 0) { this.cancel(p); return; }
      }
    } else if (act.kind === 'heal') {
      const t = this.players.get(act.target as string)?.son;
      if (!t || t.life !== 'vivo' || t.hide || t.hp >= SON_HP) { this.cancel(p); return; }
      const kit = s.inv.medkit > 0;
      if (a.pause <= 0) act.progress += SIM_DT / (kit ? HEAL_KIT : HEAL_HAND);
      if (act.progress >= 1) {
        t.hp++; if (kit) s.inv.medkit--;
        act.progress = 0; this.emit('healed', { kind: act.target as string });
        if (t.hp >= SON_HP || (act.target === p.id && s.inv.medkit <= 0)) { this.cancel(p); return; }
      }
    }
    this.dreamerSkill(p, i);
  }
  // ---- lockers ----
  /** Who is in (or going into) this locker: a dreamer hiding, a nightmare's power, or nobody. */
  lockerHolder(id: number): 'sonhador' | 'pesadelo' | null {
    for (const q of this.players.values()) {
      if (q.son?.hide?.locker === id) return 'sonhador';
      if (q.pes && q.pes.power.locker === id && q.pes.power.mode !== 'livre') return 'pesadelo';
    }
    return null;
  }
  /** Where a body stands in front of a locker, looking out of it. */
  lockerFront(id: number): { x: number; y: number; z: number; yaw: number } {
    const l = this.map.lockers[id];
    return { x: l.cx + 0.5 + l.dx, y: l.level * H, z: l.cz + 0.5 + l.dz, yaw: Math.atan2(-l.dx, -l.dz) };
  }
  /** E on a locker: in it, unless locked or someone is there. */
  private tryHide(p: MPlayer, id: number) {
    const l = this.map.lockers[id], who = this.lockerHolder(id);
    if (l.locked || who === 'sonhador') return;
    if (who === 'pesadelo') { this.caughtEntering(p, id); return; }
    this.cancel(p);
    const at = this.lockerFront(id), b = p.body;
    Object.assign(b, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, vault: null, moving: false, running: false });
    p.son!.hide = { mode: 'entrando', locker: id, t: 0, hidden: 0 };
    this.emit('hideIn', { id, x: at.x, y: at.y, z: at.z, kind: p.id });
  }
  /** A dreamer opens the locker a nightmare waits in (the capture comes with the power). */
  private caughtEntering(p: MPlayer, id: number) {
    for (const q of this.players.values()) if (q.pes?.power.locker === id && q.pes.power.mode === 'armario') { this.capture(q, p, id); return; }
  }
  /** Getting in, waiting inside (exposed after a while), getting out with E. */
  private hiding(p: MPlayer, i: Input) {
    const h = p.son!.hide!, b = p.body;
    h.t += SIM_DT;
    if (h.mode === 'entrando') { if (h.t >= HIDE_TIME) { h.mode = 'dentro'; h.t = 0; } return; }
    if (h.mode === 'dentro') {
      const was = h.hidden; h.hidden += SIM_DT;
      if (was < EXPOSE_TIME && h.hidden >= EXPOSE_TIME) this.emit('exposed', { id: h.locker, kind: p.id });
      if (i.interactPressed) { h.mode = 'saindo'; h.t = 0; this.emit('hideOut', { id: h.locker, x: b.x, y: b.y, z: b.z, kind: p.id }); }
      return;
    }
    if (h.t >= HIDE_TIME) p.son!.hide = null;
  }
  /** Skill checks while searching or healing: the host rolls them, the player's own screen runs them and answers. */
  private dreamerSkill(p: MPlayer, i: Input) {
    const s = p.son!, a = p.aux, act = s.action;
    if (!act || (act.kind !== 'search' && act.kind !== 'heal')) { s.skill = null; return; }
    if (s.skill) {
      s.skill.t += SIM_DT;
      if (i.skillId === s.skill.id) this.resolveSkill(p, i.skillOk);
      else if (s.skill.t >= SKILL_TIMEOUT) this.resolveSkill(p, false);
      return;
    }
    if (!this.skillChecks || a.pause > 0) return;
    a.skillTimer += SIM_DT;
    if (a.skillTimer < 1) return;
    a.skillTimer = 0;
    if (this.R.next() < (act.kind === 'heal' ? SKILL_CHANCE_HEAL : SKILL_CHANCE_SEARCH)) { s.skill = { ...newSkill(this.R), id: ++this.skillSeq }; this.emit('skillWarn', { kind: p.id }); }
  }
  private resolveSkill(p: MPlayer, ok: boolean) {
    const s = p.son!, b = p.body, act = s.action;
    s.skill = null; p.aux.skillTimer = 0;
    if (!act) return;
    if (ok) { act.progress = Math.min(0.999, act.progress + 0.05); this.emit('skillGood', { kind: p.id }); return; }
    act.progress = Math.max(0, act.progress - 0.3); p.aux.pause = 1;
    this.emit('skillFail', { x: b.x, y: b.y, z: b.z, kind: p.id }); this.alert(b.x, b.y, b.z, 40);
  }
  /** The shotgun: a shot stuns a nightmare up close and, with friendly fire, takes a bar off a teammate it hits. */
  private dreamerGun(p: MPlayer, i: Input) {
    const gun = p.son!.inv.gun, b = p.body;
    const r = stepGun(gun, SIM_DT, i.reloadPressed);
    if (r === 'reloaded' || r === 'reloadStart') this.emit(r, { kind: p.id });
    if (r || !i.firePressed || b.vault) return;
    const f = fireGun(gun);
    if (f === 'reload') this.emit('reloadStart', { kind: p.id }); else if (f === 'dry') this.emit('dryFire', { kind: p.id });
    if (f !== 'shot') return;
    this.emit('shot', { x: b.x, y: b.y, z: b.z, kind: p.id });
    this.twisted?.hear({ x: b.x, y: b.y, z: b.z, radius: SHOT_NOISE, kind: 'shot' });
    this.onShot?.((x, z, y) => shotDamageAt(this.nav, b, x, z, y));
    // the Zelador's fences come down under fire
    for (const at of this.wires.shoot((x, z, y) => shotDamageAt(this.nav, b, x, z, y))) this.emit('fenceDown', at);
    for (const q of this.players.values()) {
      if (q === p) continue;
      const dmg = shotDamageAt(this.nav, b, q.body.x, q.body.z, q.body.y);
      if (dmg <= 0) continue;
      if (q.pes && q.pes.power.mode !== 'livre' && q.pes.power.mode !== 'abrindo') continue;
      if (q.son?.hide || q.son?.caught) continue;
      if (q.pes && Math.hypot(q.body.x - b.x, q.body.z - b.z) <= SHOT_STUN_RANGE) {
        q.pes.stun = SHOT_STUN; q.pes.attack = 'pronto'; q.pes.breaking = null;
        this.emit('stun', { x: q.body.x, y: q.body.y, z: q.body.z, kind: q.id });
      } else if (q.son?.life === 'vivo' && this.friendlyFire) this.hurt(q.id, 1, b);
    }
  }
  private dreamerTimers(p: MPlayer) {
    const s = p.son!;
    s.boost = Math.max(0, s.boost - SIM_DT); s.invuln = Math.max(0, s.invuln - SIM_DT); s.held = Math.max(0, s.held - SIM_DT); s.slow = Math.max(0, s.slow - SIM_DT);
    if (s.life !== 'morto') return;
    const helpers = [...this.players.values()].filter((q) => q.son?.life === 'vivo' && q.son.action?.kind === 'revive' && q.son.action.target === p.id);
    s.respawn -= SIM_DT * (helpers.length ? REVIVE_MUL : 1);
    for (const q of helpers) (q.son!.action as MAction).progress = 1 - Math.max(0, s.respawn) / RESPAWN_TIME;
    if (s.respawn > 1e-9) return;
    const at = helpers.length ? s.corpse! : this.farthestSpawn(p.body);
    for (const q of helpers) q.son!.action = null;
    Object.assign(p.body, { x: at.x, y: at.y, z: at.z, vault: null, moving: false, running: false, sneaking: false });
    s.life = 'vivo'; s.hp = SON_HP; s.respawn = 0; s.corpse = null; s.boost = 0; s.invuln = INVULN_TIME;
    this.emit('respawn', { x: at.x, y: at.y, z: at.z, kind: p.id });
  }
  /** The free floor cell (either floor) farthest from every nightmare, a floor apart counting as 20 m more. */
  farthestSpawn(b: Body): { x: number; y: number; z: number } {
    const pes = [...this.players.values()].filter((q) => q.pes).map((q) => q.body);
    let best = { x: b.x, y: b.y, z: b.z }, bd = -1;
    for (const l of [0, 1]) for (let cz = 0; cz < W; cz++) for (let cx = 0; cx < W; cx++) {
      const i = idx(cx, cz);
      if (this.map.cells[l][i] !== FLOOR || this.map.block[l][i] !== B_NONE || this.map.ramp[i]) continue;
      const at = { ...b, x: cx + 0.5, y: l * H, z: cz + 0.5 };
      if (!canStand(this.map, at, at.x, at.z)) continue;
      const d = pes.length ? Math.min(...pes.map((q) => Math.hypot(q.x - at.x, q.z - at.z) + (levelOf(q.y) === l ? 0 : 20))) : 0;
      if (d > bd) { bd = d; best = { x: at.x, y: at.y, z: at.z }; }
    }
    return best;
  }
  /** A player left: a nightmare is gone; a dreamer still inside drops the keys and stays listed as gone. */
  remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (!p.son) {
      const v = p.pes?.power.victim ? this.players.get(p.pes.power.victim) : undefined;
      if (v?.son) v.son.caught = false;
      this.players.delete(id); return;
    }
    const s = p.son;
    if (s.life !== 'vivo' && s.life !== 'morto') return;
    this.cancel(p);
    for (const q of this.players.values()) if (q.son?.action && q.son.action.target === id) this.cancel(q);
    this.dropKeys(p);
    s.life = 'saiu'; s.corpse = null; s.hide = null; s.caught = false; s.held = 0;
  }
  /** Everything a guest needs for this moment; `events` are the ones since the last snap. */
  snap(events: GameEvent[] = []): Snap {
    return { t: this.time, players: [...this.players.values()].filter((p) => p.son?.life !== 'saiu').map((p) => this.snapOf(p)), world: this.world(), events };
  }
  snapOf(p: MPlayer): SnapPlayer {
    const b = p.body, mods = modsOf(p), s = p.son, g = s?.inv.gun;
    return {
      id: p.id, side: p.side, x: b.x, y: b.y, z: b.z, yaw: b.yaw, moving: b.moving, running: b.running, sneaking: b.sneaking, vault: b.vault && { ...b.vault }, ack: p.ack,
      speedMul: mods.speedMul, frozen: mods.frozen, forward: !!mods.forward, vaultMul: mods.vaultMul ?? 1, prompt: this.promptOf(p.id),
      ...(s && g ? { son: { quem: s.quem, quiet: r2(s.quiet), hp: s.hp, chances: s.chances, life: s.life, respawn: s.respawn, keys: s.inv.keys, medkit: s.inv.medkit, loaded: g.loaded, reserve: g.reserve, reloading: g.reloading, action: s.action && { ...s.action }, skill: s.skill && { ...s.skill }, aura: s.aura, corpse: s.corpse && { ...s.corpse }, hide: s.hide && { mode: s.hide.mode, locker: s.hide.locker, exposed: s.hide.hidden >= EXPOSE_TIME }, caught: s.caught, held: r2(s.held) } } : {}),
      ...(p.pes ? { pes: { kind: p.pes.kind, ...(p.pes.wire ? { wire: { down: p.pes.wire.down, charges: p.pes.wire.charges, gap: r2(p.pes.wire.gap), recharge: r2(p.pes.wire.recharge) } } : {}), attack: p.pes.attack, stun: p.pes.stun, breaking: !!p.pes.breaking, power: powerSnap(p.pes.power) } } : {}),
    };
  }
  world(): WorldState {
    const m = this.map;
    return {
      searched: m.containers.map((c) => (c.searched ? '1' : '0')).join(''),
      loot: m.containers.map((c) => (c.loot ? LOOT[c.loot] : '-')).join(''),
      pallets: m.pallets.map((pl) => pl.state[0]).join(''),
      lockers: m.lockers.map((l) => (l.locked ? '1' : l.lockUsed ? '2' : '0')).join(''),
      dropped: this.dropped.map((d) => ({ ...d })), doors: { ...this.doors },
      alerts: this.alerts.map((a) => ({ ...a })), scratches: this.scratches.flatMap((c) => [r2(c.x), r1(c.y), r2(c.z), r2(c.yaw), r1(c.t)]),
      twisted: (this.twisted?.list ?? []).flatMap((e) => [r2(e.x), r1(e.y), r2(e.z), r2(e.yaw), TSTATES.indexOf(e.state), r2(e.t), TKINDS.indexOf(e.kind)]),
      hands: (this.hands?.list ?? []).flatMap((h) => [r2(h.spot.x), r2(h.spot.z), h.spot.level, h.spot.mount === 'wall' ? 1 : 0, h.spot.nx, h.spot.nz, HSTATES.indexOf(h.state), r2(h.t)]),
      ...this.wires.pack(), result: this.result,
    };
  }
}
