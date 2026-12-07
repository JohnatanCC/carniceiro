import { type GameMap, buildMap, surface, levelOf, idx, W, H, FLOOR, B_NONE } from './map';
import { type Body, type Vault, stepBody, windowAhead, vaultWindow, canStand } from './body';
import { type Input, type GameEvent, noInput } from './game';
import type { Side } from './side';
import { Nav } from './nav';
import { rng, type Rng } from './rng';
import { newGun, dropPallet as dropPalletRule, breakPallet, pushOffPallet, underPallet } from './rules';
import type { Pallet } from './map';
import {
  type SonState, type PesState, type MAction, PES_SPEED, LUNGE_MUL, BOOST_MUL, BOOST_TIME, INVULN_TIME, SON_HP, CHANCES,
  RESPAWN_TIME, REVIVE_MUL, HEAL_RANGE, HOLD_LUNGE, LUNGE_MAX, SWING_TIME, PAUSE_HIT, PAUSE_MISS, HIT_RANGE, HIT_CONE,
  PES_VAULT, PES_BREAK, PALLET_STUN,
} from './mrules';
import { RADIUS, SP_RUN } from './body';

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
  /** a dreamer's life, keys and items; a nightmare's attack */
  son?: SonState; pes?: PesState;
}
/** What changes how a body moves this step. */
export interface Mods { speedMul: number; frozen: boolean; side: Side; /** a lunge: straight ahead whatever the keys */ forward?: boolean }
const FREE: Mods = { speedMul: 1, frozen: false, side: 'sonhador' };
export interface Dropped { id: number; x: number; y: number; z: number; n: number }
export interface MatchOpts { keys?: number; friendlyFire?: boolean }
export interface SnapPlayer { id: string; side: Side; x: number; y: number; z: number; yaw: number; moving: boolean; running: boolean; sneaking: boolean; vault: Vault | null; ack: number }
export interface Snap { t: number; players: SnapPlayer[] }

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
  if (w) vaultWindow(m, b, w, pes ? false : i.run, pes ? PES_VAULT : undefined);
}
/** How this player's body moves this step. */
export function modsOf(p: MPlayer): Mods {
  if (p.pes) {
    const busy = p.pes.attack === 'golpe' || p.pes.attack === 'pausa' || p.pes.stun > 0 || !!p.pes.breaking;
    const lunge = p.pes.attack === 'investida';
    return { side: 'pesadelo', frozen: busy, speedMul: PES_SPEED * (lunge ? LUNGE_MUL : 1), forward: lunge };
  }
  const s = p.son!;
  return { side: 'sonhador', frozen: s.life !== 'vivo', speedMul: s.boost > 0 ? BOOST_MUL : 1 };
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

export class Match {
  map: GameMap; nav: Nav; R: Rng; players = new Map<string, MPlayer>(); time = 0;
  /** keys lying on the floor (from final deaths and dreamers who left) */
  dropped: Dropped[] = [];
  /** dreamers eliminated for good */
  kills = 0;
  /** the doors shut with spikes: every death is final */
  spikes = false;
  friendlyFire: boolean;
  private events: GameEvent[] = [];
  private nextDrop = 1;
  constructor(seed: number, members: { id: string; side: Side }[], opts: MatchOpts = {}) {
    this.map = buildMap(seed, undefined, { keys: opts.keys ?? 3, locks: false, secondExit: true });
    this.nav = new Nav(this.map); this.R = rng(seed * 31 + 7);
    this.friendlyFire = opts.friendlyFire ?? true;
    const place = (side: Side, near: { x: number; y: number; z: number }) => {
      const list = members.filter((x) => x.side === side), at = spawnPoints(this.map, list.length, near);
      list.forEach((x, k) => {
        const s = at[k] ?? at[0] ?? near;
        const body: Body = { x: s.x, y: s.y, z: s.z, yaw: this.map.spawn.yaw, vault: null, moving: false, running: false, sneaking: false };
        const none: Input = { ...noInput(), yaw: body.yaw };
        const p: MPlayer = { id: x.id, side, body, ack: 0, queue: [], qseq: 0, owed: 0, last: none };
        if (side === 'sonhador') p.son = { hp: SON_HP, chances: CHANCES, life: 'vivo', respawn: 0, corpse: null, inv: { keys: 0, locks: 0, medkit: 0, gun: newGun() }, boost: 0, invuln: 0, action: null, skill: null, aura: false };
        else p.pes = { attack: 'pronto', t: 0, stun: 0, pause: 0, breaking: null };
        this.players.set(x.id, p);
      });
    };
    place('sonhador', this.map.spawn);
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
    for (const p of this.players.values()) {
      // skipped inputs (owed, or too many waiting) still pass on their presses: a vault is never lost
      const carry: Partial<Input> = {};
      const skip = () => { const x = p.queue.shift()!; for (const k of PRESSES) if (x[k]) carry[k] = true; };
      while (p.owed > 0 && p.queue.length) { skip(); p.owed--; }
      while (p.queue.length > MAX_QUEUE) skip();
      const next = p.queue.shift();
      if (!next && p.qseq > 0) p.owed = Math.min(p.owed + 1, MAX_OWED);
      const i = { ...(next ?? held(p.last)), ...carry };
      p.ack = p.qseq - p.queue.length;
      p.last = i;
      if (p.pes) this.nightmareActs(p, i);
      const ox = p.body.x, oz = p.body.z, mods = modsOf(p);
      stepPlayer(this.map, p.body, i, mods);
      // a lunge that runs into something ends there
      if (p.pes?.attack === 'investida' && !p.body.vault && Math.hypot(p.body.x - ox, p.body.z - oz) < 0.3 * SP_RUN * mods.speedMul * SIM_DT) this.swing(p);
    }
    for (const p of this.players.values()) if (p.son?.life === 'vivo') this.dreamerActs(p, p.last);
    for (const p of this.players.values()) if (p.son) this.dreamerTimers(p);
    this.time += SIM_DT;
  }
  emit(type: string, e: Omit<GameEvent, 'type'> = {}) { this.events.push({ type, ...e }); if (this.events.length > 400) this.events.splice(0, 200); }

  // ---- nightmares ----
  /** The nightmare's attack (click: swing; hold: lunge, then swing), breaking a barricade with Space, a stun wearing off. */
  private nightmareActs(p: MPlayer, i: Input) {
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
        if (i.skillPressed && !b.vault) { const pl = this.palletAhead(b); if (pl) { s.breaking = { id: pl.id, t: 0 }; this.emit('palletHit', { id: pl.id, x: b.x, y: b.y, z: b.z }); return; } }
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
      if (q.son?.life !== 'vivo' || Math.abs(q.body.y - b.y) > 1) continue;
      const dx = q.body.x - b.x, dz = q.body.z - b.z, d = Math.hypot(dx, dz);
      if (d > bd || (d > 0.5 && (dx * fx + dz * fz) / d < Math.cos(HIT_CONE))) continue;
      if (!this.nav.los({ x: b.x, y: b.y + 1, z: b.z }, { x: q.body.x, y: q.body.y + 1, z: q.body.z })) continue;
      hit = q; bd = d;
    }
    this.emit('swing', { x: b.x, y: b.y, z: b.z, kind: p.id });
    if (hit) this.hurt(hit.id, 1, b);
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
    b.vault = null; b.moving = false; b.running = false;
    s.corpse = { x: b.x, y: b.y, z: b.z };
    if (s.chances > 0 && !this.spikes) { s.life = 'morto'; s.respawn = RESPAWN_TIME; s.chances--; }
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
  /** What a living dreamer does with the keys held this step. */
  private dreamerActs(p: MPlayer, i: Input) {
    const s = p.son!, b = p.body;
    // holding E on a teammate's body
    const corpse = i.interact && !b.moving ? this.deadNear(b) : null;
    if (corpse) { if (s.action?.kind !== 'revive' || s.action.target !== corpse.id) s.action = { kind: 'revive', target: corpse.id, progress: 0 }; }
    else if (s.action?.kind === 'revive') s.action = null;
  }
  private deadNear(b: Body): MPlayer | null {
    let best: MPlayer | null = null, bd = HEAL_RANGE;
    for (const q of this.players.values()) {
      const c = q.son?.life === 'morto' ? q.son.corpse : null;
      if (!c || Math.abs(c.y - b.y) > 1) continue;
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      if (d <= bd) { bd = d; best = q; }
    }
    return best;
  }
  private dreamerTimers(p: MPlayer) {
    const s = p.son!;
    s.boost = Math.max(0, s.boost - SIM_DT); s.invuln = Math.max(0, s.invuln - SIM_DT);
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
  remove(id: string): void { this.players.delete(id); }
  snap(): Snap {
    return {
      t: this.time,
      players: [...this.players.values()].map(({ id, side, body: b, ack }) => ({ id, side, x: b.x, y: b.y, z: b.z, yaw: b.yaw, moving: b.moving, running: b.running, sneaking: b.sneaking, vault: b.vault && { ...b.vault }, ack })),
    };
  }
}
