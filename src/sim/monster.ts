import { H, levelOf, zoneAt, idx, B_PALLET, Locker, Pallet } from './map';
import { P3 } from './nav';
import type { Game } from './game';
import { TELEPORTE_DIST, TELEPORTE_RECARGA } from './dificuldade';
import { type PesKind, type WireState, newWireState, BURST_CHARGES, BURST_GAP, BURST_RECHARGE, BURST_RANGE, wireBetween } from './zelador';

export type MState = 'patrol' | 'wait' | 'investigate' | 'chase' | 'windup' | 'recover' | 'breaking' | 'stunned' | 'search' | 'toLocker' | 'inLocker' | 'exitLocker' | 'ceiling' | 'dropping';
export interface Noise { x: number; y: number; z: number; radius: number; kind: string }
export const LOCKER_MAX = 10, LOCKER_FOG = 5, LOCK_DELAY = 2.5, EXIT_BASE = 0.5, CHASE_LOSE = 5, LOCKER_TRIGGER = 3.2;
/** seconds to break a downed barricade; how long a go-around decision holds */
const BREAK_TIME = 2.2, AVOID_TIME = 4;
/** metres of slack in favour of going around: with ~14 m loops an exact tie would almost always mean breaking */
const AROUND_SLACK = 3;
/** m/s — player runs at 4.6: in a chase he is slightly slower, so breaking line of sight matters */
const SP_PATROL = 2.0, SP_INVEST = 3.0, SP_CHASE = 4.4, SP_SEARCH = 2.7, SP_LUNGE = 5.4;
/**
 * O Zelador played by the game: a little slower than the Carniceiro all round, slower still with the blade down. He
 * drags it wherever he is not closing in (so his rounds leave wire), has no lockers and no ceiling, and in a chase
 * with the player in sight BURST_MIN..BURST_RANGE m away he stops to send a burst (BURST_STAND s on the spot).
 */
export const ZEL_SLOWER = 0.93, ZEL_DRAGGING = 0.85, BURST_MIN = 4, BURST_STAND = 0.7, DRAG_FROM = 6;

export class Monster {
  x: number; y: number; z: number; yaw = 0;
  state: MState = 'patrol'; t = 0; path: P3[] = [];
  /** which nightmare this is; the Zelador's blade and charges (null for the Carniceiro); seconds left of his burst's stab, for the view */
  kind: PesKind; wire: WireState | null; burstT = 0;
  lockerId = -1; hops = 0; stay = 0; fog = false; onCeiling = false; chasing = false; sees = false;
  seeAcc = 0; noSight = 0; tension = 0; lost = 0; lastSeen: P3;
  interest: Float32Array; lastVisit: Float32Array;
  /** seconds until he can jump to a locker again (the Pesadelo: dificuldade.ts) */
  teleCd = 0;
  private repath = 0; private dur = 0; private spin = 1; private exitAggro = false; private palletId = -1; private stepAcc = 0;
  private lockerAfter = 50; private searchPts: P3[] = [];
  /** go-arounds per downed barricade in the current chase (after 2 he always breaks it) */
  palletRounds = new Map<number, number>();
  private avoidPallet = -1; private avoidT = 0;

  constructor(public g: Game) {
    const s = g.map.monsterSpawn;
    this.x = s.x; this.y = s.y; this.z = s.z; this.lastSeen = { ...s };
    this.interest = new Float32Array(g.map.zones.length); this.lastVisit = new Float32Array(g.map.zones.length);
    this.lockerAfter = g.R.range(45, 70);
    this.kind = g.kind; this.wire = this.kind === 'zelador' ? newWireState() : null;
  }
  private get zel() { return this.kind === 'zelador'; }
  private set(s: MState) { this.state = s; this.t = 0; }
  private dist(): number { const p = this.g.player; return Math.hypot(p.x - this.x, p.z - this.z); }
  private sameLevel(): boolean { return Math.abs(this.g.player.y - this.y) < 1.3; }
  insideLocker(id: number): boolean { return (this.state === 'inLocker' || this.state === 'exitLocker') && this.lockerId === id; }

  canSee(): boolean {
    const p = this.g.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    if (d > (p.sneaking ? 9 : 15) || !this.sameLevel()) return false;
    if (d > 1.5) { const dot = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / d; if (dot < (this.chasing ? -0.2 : 0.3)) return false; }
    return this.g.nav.los({ x: this.x, y: this.y, z: this.z }, p);
  }
  /** Barricade he is currently going around (-1 when none). */
  avoidingPallet(): number { return this.avoidT > 0 ? this.avoidPallet : -1; }
  private avoidArg() { const pl = this.avoidT > 0 ? this.g.map.pallets[this.avoidPallet] : undefined; return pl && pl.state === 'down' ? { level: pl.level, cells: pl.cells } : undefined; }
  private goTo(x: number, z: number, y: number): boolean {
    const from = { x: this.x, y: this.y, z: this.z }, avoid = this.avoidArg();
    let path = this.g.nav.findPath(from, { x, y, z }, avoid);
    // the way around got cut off: drop the go-around and take the direct route (he will break the barricade)
    if (!path && avoid) { this.avoidT = 0; path = this.g.nav.findPath(from, { x, y, z }); }
    this.path = path ?? [];
    return path !== null;
  }
  /** Follows the current path; true when it is finished. */
  private moveAlong(dt: number, speed: number): boolean {
    const w = this.wire;
    let budget = speed * dt * (w ? (w.down ? ZEL_DRAGGING : ZEL_SLOWER) : 1);
    while (this.path.length && budget > 0) {
      const tgt = this.path[0], dx = tgt.x - this.x, dz = tgt.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { this.y = tgt.y; this.path.shift(); continue; }
      const step = Math.min(budget, d), k = step / d;
      this.x += dx * k; this.z += dz * k; this.y += (tgt.y - this.y) * k; budget -= step;
      let da = Math.atan2(dx, dz) - this.yaw; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      this.yaw += da * Math.min(1, dt * 10);
      // the Zelador has no footsteps (he is heard breathing); his blade, when down, strings the floor he crosses
      if (w) { if (w.down) this.g.wires.lay(levelOf(this.y), Math.floor(this.x), Math.floor(this.z)); continue; }
      this.stepAcc += step;
      if (this.stepAcc > 1.4) { this.stepAcc = 0; this.g.emit('mstep', { x: this.x, y: this.y, z: this.z }); }
    }
    return this.path.length === 0;
  }

  update(dt: number) {
    const g = this.g, p = g.player;
    this.t += dt; this.noSight += dt; this.tension += dt; this.teleCd = Math.max(0, this.teleCd - dt);
    for (let i = 0; i < this.interest.length; i++) this.interest[i] *= Math.exp(-dt / 150);
    const hidden = this.state === 'inLocker' || this.state === 'exitLocker' || this.state === 'ceiling' || this.state === 'dropping';
    this.sees = !hidden && this.canSee();
    if (this.sees) {
      this.seeAcc += dt; this.noSight = 0; this.lastSeen = { x: p.x, y: p.y, z: p.z };
      const z = zoneAt(g.map, p.x, p.z, p.y); if (z >= 0) this.interest[z] = Math.min(6, this.interest[z] + dt * (this.chasing ? 0.25 : 1));
    } else this.seeAcc = Math.max(0, this.seeAcc - dt);
    if (this.dist() < 12 && this.sameLevel()) this.tension = 0;
    const spotted = this.seeAcc > 0.35 || (this.sees && this.dist() < 4);
    const z = this.wire;
    if (z) {
      // his clocks, as a player's (match.ts); the blade is down on his rounds and, in a chase, until he is close
      z.gap = Math.max(0, z.gap - dt); this.burstT = Math.max(0, this.burstT - dt);
      if (z.charges < BURST_CHARGES && (z.recharge += dt) >= BURST_RECHARGE - 1e-6) { z.charges++; z.recharge = 0; }
      if (z.charges >= BURST_CHARGES) z.recharge = 0;
      z.down = ['patrol', 'investigate', 'search'].includes(this.state) || (this.state === 'chase' && (!this.sees || this.dist() > DRAG_FROM));
    }

    switch (this.state) {
      case 'patrol':
        if (spotted) return this.startChase();
        if (!this.zel && this.noSight > this.lockerAfter) { this.noSight = 0; this.lockerAfter = g.R.range(45, 70); if (this.goLocker()) return; }
        if (this.tension > 75) { this.tension = 35; this.directorPush(); }
        if (!this.path.length) this.pickPatrol();
        if (this.moveAlong(dt, SP_PATROL)) {
          const z = zoneAt(g.map, this.x, this.z, this.y); if (z >= 0) this.lastVisit[z] = g.time;
          // in a place where the player keeps showing up, sometimes wait on the ceiling instead
          if (!this.zel && z >= 0 && this.interest[z] > 0.8 && Math.abs(this.y - levelOf(this.y) * H) < 0.05 && this.dist() > 6 && g.R.next() < 0.3) { this.path = []; this.onCeiling = true; this.set('ceiling'); g.emit('ceilingArrive', { x: this.x, y: this.y, z: this.z }); }
          else this.wait(g.R.range(1.5, 3.5));
        }
        break;
      case 'wait':
        if (spotted) return this.startChase();
        this.yaw += dt * 0.9 * this.spin;
        if (this.t > this.dur) this.set('patrol');
        break;
      case 'investigate':
        if (spotted) return this.startChase();
        if (this.moveAlong(dt, SP_INVEST)) this.wait(3);
        break;
      case 'chase': {
        this.lost = this.sees ? 0 : this.lost + dt;
        if (this.tryTeleport()) break;
        this.updateAvoid(dt);
        if (this.lost > CHASE_LOSE) { this.endChase(); this.searchPts = [{ ...this.lastSeen }]; this.set('search'); this.goTo(this.lastSeen.x, this.lastSeen.z, this.lastSeen.y); break; }
        this.repath -= dt;
        if (this.repath <= 0) { this.repath = 0.25; const tgt = this.lost < 1.5 ? p : this.lastSeen; this.goTo(tgt.x, tgt.z, tgt.y); }
        if (this.checkPallet()) break;
        if (this.tryBurst()) break;
        this.moveAlong(dt, SP_CHASE);
        if (this.sees && this.dist() < 1.7) { this.set('windup'); g.emit('swing', { x: this.x, y: this.y, z: this.z }); }
        break;
      }
      case 'windup':
        this.repath -= dt;
        if (this.repath <= 0) { this.repath = 0.15; this.goTo(p.x, p.z, p.y); }
        if (!this.checkPallet()) this.moveAlong(dt, SP_LUNGE);
        if (this.t >= 0.4) {
          const hit = this.dist() < 2.0 && this.sameLevel() && g.nav.los({ x: this.x, y: this.y, z: this.z }, p) && !wireBetween(g.map, levelOf(this.y), this.x, this.z, p.x, p.z);
          if (hit) g.damagePlayer(g.golpe, this);
          this.dur = hit ? 2.7 : 1.3; this.set('recover');
        }
        break;
      case 'recover': if (this.t >= this.dur) { this.repath = 0; this.set('chase'); } break;
      case 'stunned': if (this.t >= this.dur) { this.repath = 0; if (this.chasing) this.set('chase'); else this.startChase(); } break;
      case 'breaking':
        if (this.t >= BREAK_TIME) { const pl = g.map.pallets[this.palletId]; if (pl && pl.state === 'down') g.breakPallet(pl); this.repath = 0; this.set('chase'); }
        break;
      case 'search':
        if (spotted) return this.startChase();
        if (this.moveAlong(dt, SP_SEARCH)) {
          if (this.searchPts.length < 3) { const a = g.R.range(0, 6.28), r = g.R.range(3, 8); const q = { x: this.lastSeen.x + Math.cos(a) * r, y: this.lastSeen.y, z: this.lastSeen.z + Math.sin(a) * r }; this.searchPts.push(q); this.goTo(q.x, q.z, q.y); }
          else this.wait(2);
        }
        if (this.t > 12) this.set('patrol');
        break;
      case 'toLocker':
        if (spotted) return this.startChase();
        if (this.moveAlong(dt, 3.0)) { this.hops = 0; this.enterLocker(this.chooseDest(), undefined); }
        break;
      case 'inLocker': {
        const l = g.map.lockers[this.lockerId], fx = l.cx + 0.5 + l.dx, fz = l.cz + 0.5 + l.dz;
        if (!this.fog && this.t >= LOCKER_FOG) { this.fog = true; g.emit('growlStart', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 }); }
        const near = levelOf(p.y) === l.level && Math.abs(p.y - l.level * H) < 1 && Math.hypot(p.x - fx, p.z - fz) < LOCKER_TRIGGER;
        if (near && this.t > 1.0) this.beginExit(true);
        else if (this.t >= Math.min(this.stay, LOCKER_MAX)) {
          if (this.hops < 2 && g.R.next() < 0.55) { this.hops++; this.enterLocker(this.chooseDest(), undefined); }
          else this.beginExit(false);
        }
        break;
      }
      case 'exitLocker':
        if (this.t >= this.dur) {
          const l = g.map.lockers[this.lockerId];
          if (l.locked) { l.locked = false; g.emit('lockBreak', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 }); }
          g.emit('lockerBurst', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 });
          this.x = l.cx + 0.5 + l.dx; this.z = l.cz + 0.5 + l.dz; this.y = l.level * H; this.yaw = Math.atan2(l.dx, l.dz);
          this.leaveLocker();
          if (this.exitAggro || this.canSee()) this.startChase(); else { this.path = []; this.set('patrol'); }
        }
        break;
      case 'ceiling':
        if (this.t > 1 && this.sameLevel() && this.dist() < 2.0) { this.set('dropping'); g.emit('ceilingDrop', { x: this.x, y: this.y, z: this.z }); }
        else if (this.t > 25) { this.onCeiling = false; g.emit('ceilingLeave'); this.path = []; this.set('patrol'); }
        break;
      case 'dropping':
        if (this.t >= 0.7) {
          this.onCeiling = false; g.emit('ceilingLeave');
          if (this.sameLevel() && this.dist() < 2.3) g.damagePlayer(g.golpe, this);
          this.startChase(); this.dur = 1.5; this.set('recover');
        }
        break;
    }
  }

  /** The Zelador's burst: the player in sight on this floor, far enough and in reach, a charge to spend. He turns to them and stabs the floor. */
  private tryBurst(): boolean {
    const z = this.wire, g = this.g, p = g.player, d = this.dist();
    if (!z || z.charges <= 0 || z.gap > 0 || !this.sees || !this.sameLevel() || d < BURST_MIN || d > BURST_RANGE || this.t < 0.3) return false;
    const dx = (p.x - this.x) / d, dz = (p.z - this.z) / d;
    z.charges--; z.gap = BURST_GAP; z.down = true; this.burstT = BURST_STAND; this.yaw = Math.atan2(dx, dz); this.path = [];
    g.wires.start('zelador', levelOf(this.y), this.x, this.z, dx, dz);
    g.emit('wireBurst', { x: this.x, y: this.y, z: this.z });
    this.dur = BURST_STAND; this.set('recover');
    return true;
  }
  private wait(d: number) { this.dur = d; this.spin = this.g.R.next() < 0.5 ? -1 : 1; this.path = []; this.set('wait'); }
  private startChase() {
    if (!this.chasing) { this.chasing = true; this.g.emit('chaseStart', { x: this.x, y: this.y, z: this.z }); }
    this.lost = 0; this.repath = 0; this.tension = 0; this.set('chase');
  }
  private endChase() {
    this.palletRounds.clear(); this.avoidPallet = -1; this.avoidT = 0;
    if (this.chasing) { this.chasing = false; this.g.emit('chaseEnd'); }
  }
  /** Counts down the go-around; ends it early when the player crosses to his side of that barricade. */
  private updateAvoid(dt: number) {
    if (this.avoidT <= 0) return;
    this.avoidT -= dt;
    const pl = this.g.map.pallets[this.avoidPallet], p = this.g.player;
    if (!pl || pl.state !== 'down') { this.avoidT = 0; return; }
    const [cx, cz] = pl.cells[0];
    const side = (x: number, z: number) => (pl.alongX ? Math.sign(z - (cz + 0.5)) : Math.sign(x - (cx + 0.5)));
    if (side(p.x, p.z) === side(this.x, this.z)) { this.avoidT = 0; this.repath = 0; }
  }
  stun(d: number) { if (this.state === 'inLocker' || this.state === 'exitLocker' || this.state === 'ceiling') return; if (this.state === 'stunned' && this.dur - this.t >= d) return; this.dur = d; this.path = []; this.set('stunned'); this.g.emit('stun', { x: this.x, y: this.y, z: this.z }); }

  private checkPallet(): boolean {
    const g = this.g, nxt = this.path[0];
    if (!nxt || Math.hypot(nxt.x - this.x, nxt.z - this.z) > 1.1) return false;
    const lvl = levelOf(this.y), cx = Math.floor(nxt.x), cz = Math.floor(nxt.z);
    if (g.map.block[lvl][idx(cx, cz)] !== B_PALLET) return false;
    const pl = g.map.pallets.find((q) => q.level === lvl && q.state === 'down' && q.cells.some(([a, b]) => a === cx && b === cz));
    if (!pl) return false;
    if (this.chasing && this.goAround(pl)) return false;
    this.palletId = pl.id; this.set('breaking'); g.emit('palletHit', { x: this.x, y: this.y, z: this.z });
    return true;
  }

  /** Faster to go around the loop than to break it (2.2 s + the direct path)? Then take the loop, at most twice per barricade per chase. */
  private goAround(pl: Pallet): boolean {
    const g = this.g, rounds = this.palletRounds.get(pl.id) ?? 0;
    if (rounds >= 2) return false;
    const tgt = this.lost < 1.5 ? g.player : this.lastSeen, me = { x: this.x, y: this.y, z: this.z };
    const around = g.nav.findPath(me, tgt, { level: pl.level, cells: pl.cells });
    if (!around) return false;
    const length = (pts: P3[]) => { let d = 0, a: P3 = me; for (const b of pts) { d += Math.hypot(b.x - a.x, b.z - a.z); a = b; } return d; };
    if (length(around) >= length(this.path) + BREAK_TIME * SP_CHASE + AROUND_SLACK) return false;
    this.palletRounds.set(pl.id, rounds + 1); this.avoidPallet = pl.id; this.avoidT = AVOID_TIME; this.path = around; this.repath = 0.25;
    return true;
  }
  private pickPatrol() {
    const g = this.g, zs = g.map.zones, cur = zoneAt(g.map, this.x, this.z, this.y);
    for (let tries = 0; tries < 6; tries++) {
      let total = 0; const w: number[] = [];
      for (const z of zs) { const v = z.free.length === 0 || z.id === cur ? 0 : 0.4 + 3 * this.interest[z.id] + Math.min(2, (g.time - this.lastVisit[z.id]) / 90); w.push(v); total += v; }
      let r = g.R.next() * total, pick = zs[0];
      for (const z of zs) { r -= w[z.id]; if (r <= 0) { pick = z; break; } }
      const c = g.R.pick(pick.free);
      if (this.goTo((c % 46) + 0.5, Math.floor(c / 46) + 0.5, pick.level * H) && this.path.length) return;
    }
  }
  /** Pacing only: move to somewhere near the player that is out of their sight. */
  private directorPush() {
    const g = this.g, p = g.player;
    for (let tries = 0; tries < 30; tries++) {
      const a = g.R.range(0, 6.28), r = g.R.range(10, 20), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = levelOf(p.y) * H;
      if (g.nav.node(x, z, y) < 0 || g.nav.cost(g.nav.node(x, z, y)) === Infinity) continue;
      if (g.nav.los({ x, y, z }, p)) continue;
      if (this.goTo(x, z, y) && this.path.length) { if (this.state !== 'patrol') this.set('patrol'); return; }
    }
  }
  private goLocker(): boolean {
    const g = this.g; let best: Locker | null = null, bd = Infinity;
    for (const l of g.map.lockers) { const d = Math.hypot(l.cx + 0.5 - this.x, l.cz + 0.5 - this.z) + Math.abs(l.level * H - this.y) * 6; if (d < bd) { bd = d; best = l; } }
    if (!best || !this.goTo(best.cx + 0.5 + best.dx, best.cz + 0.5 + best.dz, best.level * H)) return false;
    this.lockerId = best.id; this.set('toLocker'); return true;
  }
  private chooseDest(): number {
    const g = this.g, p = g.player; let best = 0, bs = -Infinity;
    for (const l of g.map.lockers) {
      if (l.id === this.lockerId) continue;
      const fx = l.cx + 0.5 + l.dx, fz = l.cz + 0.5 + l.dz, fy = l.level * H, same = levelOf(p.y) === l.level, d = Math.hypot(fx - p.x, fz - p.z);
      const z = g.map.zoneOf[l.level][idx(l.cx + l.dx, l.cz + l.dz)];
      let s = (z >= 0 ? this.interest[z] * 3 : 0) + g.R.next() * 3;
      if (same && d >= 6 && d <= 22 && !g.nav.los({ x: fx, y: fy, z: fz }, p)) s += 4;
      if (same && d < 6) s -= 5;
      if (s > bs) { bs = s; best = l.id; }
    }
    return best;
  }
  /**
   * The Pesadelo: chasing someone TELEPORTE_DIST m or more away, he vanishes and comes out of the locker nearest them,
   * still in the chase (its music goes on). Once every TELEPORTE_RECARGA s; never the Zelador (he has no lockers).
   */
  private tryTeleport(): boolean {
    const g = this.g, p = g.player;
    if (this.zel || g.dificuldade !== 'pesadelo' || this.teleCd > 0 || !g.map.lockers.length) return false;
    if (Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z) < TELEPORTE_DIST) return false;
    let l = g.map.lockers[0], bd = Infinity;
    for (const k of g.map.lockers) { const d = Math.hypot(k.cx + 0.5 + k.dx - p.x, k.level * H - p.y, k.cz + 0.5 + k.dz - p.z); if (d < bd) { bd = d; l = k; } }
    this.teleCd = TELEPORTE_RECARGA;
    g.emit('pesTeleporte', { id: l.id, x: this.x, y: this.y, z: this.z });   // where he vanished
    this.leaveLocker(); this.lockerId = l.id; this.x = l.cx + 0.5; this.z = l.cz + 0.5; this.y = l.level * H; this.path = []; this.onCeiling = false;
    g.emit('lockerShake', { id: l.id, x: this.x, y: this.y, z: this.z });
    this.beginExit(true);
    return true;
  }
  /** Teleports into a locker: it shakes on arrival. */
  enterLocker(id: number, stay: number | undefined) {
    const g = this.g, l = g.map.lockers[id];
    this.leaveLocker(); this.endChase();
    this.lockerId = id; this.x = l.cx + 0.5; this.z = l.cz + 0.5; this.y = l.level * H; this.path = [];
    this.stay = stay ?? g.R.range(3, LOCKER_MAX); this.fog = false; this.onCeiling = false;
    this.set('inLocker'); g.emit('lockerShake', { id, x: this.x, y: this.y, z: this.z });
  }
  private leaveLocker() { if (this.fog) { this.fog = false; this.g.emit('growlStop'); } }
  private beginExit(aggro: boolean) {
    const g = this.g, l = g.map.lockers[this.lockerId];
    this.exitAggro = aggro; this.dur = EXIT_BASE + (l.locked ? LOCK_DELAY : 0); this.set('exitLocker');
    if (l.locked) g.emit('lockStruggle', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 });
  }
  /** Player touched the locker he is hiding in. */
  grabFromLocker() {
    const g = this.g, l = g.map.lockers[this.lockerId];
    g.emit('lockerBurst', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 });
    if (l.locked) { l.locked = false; g.emit('lockBreak', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 }); }
    this.x = l.cx + 0.5 + l.dx; this.z = l.cz + 0.5 + l.dz; this.leaveLocker();
    g.damagePlayer(g.golpe, this); this.startChase(); this.dur = 2.7; this.set('recover');
  }

  hear(n: Noise) {
    if (!['patrol', 'wait', 'investigate', 'search', 'toLocker'].includes(this.state)) return;
    const d = Math.hypot(n.x - this.x, n.z - this.z), r = Math.abs(n.y - this.y) < 1.3 ? n.radius : n.radius * 0.5;
    if (d > r) return;
    if (this.goTo(n.x, n.z, n.y)) this.set('investigate');
  }

  /** A key was taken: appear near the player, in a locker or on the ceiling outside the room. */
  onKeyPicked() {
    const g = this.g, p = g.player;
    if (this.chasing || ['windup', 'recover', 'breaking', 'stunned', 'dropping'].includes(this.state)) return;
    // the Zelador has no way but his feet: he comes walking
    if (this.zel) { if (this.goTo(p.x, p.z, p.y)) this.set('investigate'); return; }
    const lvl = levelOf(p.y), zid = zoneAt(g.map, p.x, p.z, p.y), zone = zid >= 0 ? g.map.zones[zid] : null;
    const spots = zone && zone.kind === 'room' ? zone.doors.filter((d) => Math.hypot(d.ox + 0.5 - p.x, d.oz + 0.5 - p.z) >= 2.5) : [];
    const lockers = g.map.lockers.filter((l) => { if (l.level !== lvl) return false; const d = Math.hypot(l.cx + 0.5 + l.dx - p.x, l.cz + 0.5 + l.dz - p.z); return d >= 3.5 && d <= 18; })
      .sort((a, b) => Math.hypot(a.cx - p.x, a.cz - p.z) - Math.hypot(b.cx - p.x, b.cz - p.z));
    const useCeiling = spots.length > 0 && (lockers.length === 0 || g.R.next() < 0.5);
    if (useCeiling) {
      const d = g.R.pick(spots);
      this.leaveLocker(); this.x = d.ox + 0.5; this.z = d.oz + 0.5; this.y = lvl * H; this.path = []; this.lockerId = -1;
      this.onCeiling = true; this.set('ceiling'); g.emit('ceilingArrive', { x: this.x, y: this.y, z: this.z });
    } else if (lockers.length) {
      const hiddenFirst = lockers.find((l) => !g.nav.los({ x: l.cx + 0.5 + l.dx, y: lvl * H, z: l.cz + 0.5 + l.dz }, p)) ?? lockers[0];
      this.hops = 2; this.enterLocker(hiddenFirst.id, LOCKER_MAX);
    } else if (this.goTo(p.x, p.z, p.y)) this.set('investigate');
  }
}
