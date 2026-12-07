import { noInput, type Input } from './game';
import type { Match, MPlayer } from './match';
import { SON_HP, EXPOSE_TIME } from './mrules';
import type { P3 } from './nav';
import { FLOOR, H, W, STEP, idx, levelOf } from './map';

/**
 * Bots: players the host's computer plays. Each one only produces an Input per fixed step, like a person at the keys
 * would, so the match treats it as anyone else (the guests see it move, strike and fall the same way).
 */

/** how far the nightmare sees (in front, in the open), hears a dreamer running, hears one anyway (m); how long it remembers */
export const BOT_VE = 22, BOT_OUVE_CORRENDO = 16, BOT_OUVE_PERTO = 4.5, BOT_MEMORIA = 7;
/** how far it hears a dreamer rummaging in a drawer or working a door lock (m) */
export const BOT_OUVE_MEXENDO = 12;
/** how fast it turns (rad/s): a person's mouse, not a turret */
const GIRO = 7;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

interface Seen extends P3 { t: number; id: string }

/** The way to a point, without its first points when the body is already past them (else, replanning often, it
 * turns back to the node it stands in and dithers there, as on a stair ramp). */
function route(mt: Match, b: P3, to: P3): P3[] {
  const p = mt.nav.findPath(b, to) ?? [];
  while (p.length > 1 && Math.abs(p[1].y - b.y) <= STEP && Math.hypot(p[1].x - b.x, p[1].z - b.z) <= Math.hypot(p[1].x - p[0].x, p[1].z - p[0].z) + 0.05) p.shift();
  return p;
}

/**
 * The nightmare bot (O Carniceiro or O Zelador): walks the school from room to room, goes to a noise, chases a
 * dreamer it sees or hears, lunges when a few metres off and strikes when close; it breaks a barricade or vaults the
 * window it got stuck on.
 */
export class BotPesadelo {
  private path: P3[] = []; private goal: P3 | null = null; private planT = -99; private goalT = -99;
  private seen: Seen | null = null; private visible = false; private n = 0;
  private hold = 0; private clickPending = false;
  private stuck = 0; private lx = NaN; private lz = NaN; private sideT = 0; private sideDir = 1;
  private alertT = -99;
  /** standing where it meant to go, looking around (s left), and which way it turns */
  private linger = 0; private lookDir = 1;
  constructor(readonly id: string, private rnd: () => number) {}

  think(mt: Match): Input {
    const i = noInput(), me = mt.players.get(this.id);
    if (!me?.pes) return i;
    const b = me.body, s = me.pes, t = mt.time;
    i.yaw = b.yaw;
    if (this.n++ % 5 === 0) this.perceive(mt, me);
    if (this.seen && t - this.seen.t > BOT_MEMORIA) this.seen = null;
    const tgt = this.seen ? mt.players.get(this.seen.id) : undefined;

    // where to: the dreamer (seen or last heard), else a fresh noise, else somewhere in the school
    if (this.seen) { this.linger = 0; this.setGoal(this.seen, t); }
    else {
      const a = mt.alerts.filter((x) => x.t < 4).sort((p, q) => p.t - q.t)[0];
      if (a && t - a.t - this.alertT > 0.5) { this.alertT = t - a.t; this.setGoal(a, t, true); }
      else if (this.goal && this.near(b, this.goal, 1.2) && this.linger <= 0 && t - this.goalT > 0.5) { this.linger = 1.2 + this.rnd() * 1.5; this.lookDir = this.rnd() < 0.5 ? -1 : 1; this.goal = null; this.path = []; }
      else if (this.linger <= 0 && (!this.goal || t - this.goalT > 25)) this.setGoal(this.wander(mt, b), t, true);
      if (this.linger > 0) { this.linger -= 1 / 60; i.yaw = b.yaw + this.lookDir * 1.6 / 60; }
    }
    // reached where the dreamer was and nothing there: forget him
    if (this.seen && !this.visible && this.near(b, this.seen, 1)) this.seen = null;

    // the path, kept fresh while chasing
    if (this.goal && (this.path.length === 0 || t - this.planT > (this.seen ? 0.5 : 4))) {
      this.path = route(mt, b, this.goal); this.planT = t;
      if (!this.path.length && !this.seen) this.goal = null;
    }
    while (this.path.length && this.near(b, this.path[0], 0.45)) this.path.shift();

    // steer: straight at a dreamer in sight and near, else along the path
    let aim: P3 | null = this.path[0] ?? null;
    const direct = this.visible && tgt && Math.hypot(tgt.body.x - b.x, tgt.body.z - b.z) < 7;
    if (direct) aim = tgt!.body;
    const busy = s.attack === 'golpe' || s.attack === 'pausa' || s.stun > 0 || s.breaking || s.power.mode !== 'livre' || !!b.vault;
    if (aim) {
      const want = yawTo(aim.x - b.x, aim.z - b.z), d = wrap(want - b.yaw), max = GIRO / 60;
      i.yaw = b.yaw + Math.max(-max, Math.min(max, d));
      // turn on the spot when facing away (or when the point is too near to curve onto), then walk
      if (Math.abs(d) < (Math.hypot(aim.x - b.x, aim.z - b.z) < 1.5 ? 0.45 : 1.2)) i.mz = 1;
    }

    // stuck on something (a barricade down, a window, a corner): Space, then a step aside
    if (!busy && i.mz > 0) {
      const moved = Number.isNaN(this.lx) ? 1 : Math.hypot(b.x - this.lx, b.z - this.lz);
      this.stuck = moved < 0.01 ? this.stuck + 1 / 60 : Math.max(0, this.stuck - 1 / 30);
      if (this.stuck > 0.6) { i.skillPressed = true; this.stuck = 0; this.sideT = 0.5; this.sideDir = this.rnd() < 0.5 ? -1 : 1; this.planT = -99; }
    } else this.stuck = 0;
    this.lx = b.x; this.lz = b.z;
    if (this.sideT > 0) { this.sideT -= 1 / 60; i.mx = this.sideDir; }

    // the attack: a click when close, held (the lunge) when a few metres off, let go once on him
    if (this.clickPending) { this.clickPending = false; i.fire = false; }
    else if (this.hold > 0) {
      this.hold += 1 / 60;
      const d = tgt ? Math.hypot(tgt.body.x - b.x, tgt.body.z - b.z) : 99;
      i.fire = !(d < 1.3 || this.hold > 0.75 || s.attack === 'golpe' || s.attack === 'pausa');
      if (!i.fire) this.hold = 0;
    } else if (tgt && this.visible && s.attack === 'pronto' && !busy) {
      const dx = tgt.body.x - b.x, dz = tgt.body.z - b.z, d = Math.hypot(dx, dz), off = Math.abs(wrap(yawTo(dx, dz) - b.yaw));
      if (d < 1.6 && off < 0.4) { i.fire = true; i.firePressed = true; this.clickPending = true; }
      else if (d > 2.2 && d < 4.2 && off < 0.18) { i.fire = true; i.firePressed = true; this.hold = 1 / 60; }
    }
    return i;
  }

  private near(b: P3, p: P3, r: number) { return Math.hypot(b.x - p.x, b.z - p.z) < r && Math.abs(b.y - p.y) < 1.5; }
  private setGoal(p: P3, t: number, fresh = false) {
    const g = { x: p.x, y: p.y, z: p.z };
    if (!this.goal || Math.hypot(g.x - this.goal.x, g.z - this.goal.z) > 1.5 || Math.abs(g.y - this.goal.y) > 1) { this.path = []; this.planT = -99; }
    this.goal = g; if (fresh || !this.goalT) this.goalT = t;
  }
  /** a dreamer seen in front and in the open, or heard; the nearest */
  private perceive(mt: Match, me: MPlayer) {
    const b = me.body, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    let best: Seen | null = null, bd = Infinity, vis = false;
    for (const p of mt.players.values()) {
      const s = p.son;
      if (!s || s.life !== 'vivo' || s.hide || Math.abs(p.body.y - b.y) > 1.5) continue;
      const dx = p.body.x - b.x, dz = p.body.z - b.z, d = Math.hypot(dx, dz);
      const front = d < 3 || (dx * fx + dz * fz) / d > 0.35;
      const sees = d < BOT_VE && front && mt.nav.los({ x: b.x, y: b.y + 1.5, z: b.z }, { x: p.body.x, y: p.body.y + 1.2, z: p.body.z });
      const hears = d < BOT_OUVE_PERTO || (p.body.running && d < BOT_OUVE_CORRENDO) || (!!s.action && s.action.kind !== 'heal' && d < BOT_OUVE_MEXENDO);
      if (!(sees || hears) || d >= bd) continue;
      bd = d; vis = sees; best = { x: p.body.x, y: p.body.y, z: p.body.z, t: mt.time, id: p.id };
    }
    this.visible = vis;
    if (best) this.seen = best;
  }
  /** somewhere to look: a door once keys are going in, a container or a locker (where dreamers go), else any floor cell */
  private wander(mt: Match, b: P3): P3 {
    const m = mt.map, lvl = levelOf(b.y);
    if (mt.doors.keys > 0 && this.rnd() < 0.35) { const e = mt.exits()[Math.floor(this.rnd() * mt.exits().length)]; if (e && Math.hypot(e.x - b.x, e.z - b.z) > 8) return { x: e.x, y: 0, z: e.z }; }
    for (let k = 0; k < 12; k++) {
      const spots = this.rnd() < 0.7 ? m.containers : m.lockers, s = spots[Math.floor(this.rnd() * spots.length)];
      if (s && (s.level === lvl || this.rnd() < 0.35) && Math.hypot(s.cx + 0.5 - b.x, s.cz + 0.5 - b.z) > 6) return { x: s.cx + 0.5, y: s.level * H, z: s.cz + 0.5 };
    }
    for (let k = 0; k < 60; k++) {
      const cx = Math.floor(this.rnd() * W), cz = Math.floor(this.rnd() * W);
      if (m.cells[lvl][idx(cx, cz)] === FLOOR) return { x: cx + 0.5, y: lvl * H, z: cz + 0.5 };
    }
    return { x: b.x, y: b.y, z: b.z };
  }
}

/** how far the dreamer bot sees a nightmare (all round but straight behind, in the open), how near it feels one anyway
 * (the heartbeat) (m); how long it keeps running once it lost it (s) */
export const SON_VE = 18, SON_SENTE = 8, SON_FOGE = 3;
/** seen nearer than this (m), it runs even if the nightmare is looking elsewhere */
export const SON_PERTO = 11;
/** how long it keeps away from where it last saw one (s) */
export const SON_EVITA = 25;
/** how long, with no nightmare about, before it heals or helps a teammate (s) */
const SOSSEGO = 4;
/** the middling player: answers a skill check this many seconds in and gets it right this often; takes this long to
 * react to a nightmare; would rather hide (when unseen, near a locker), shoot (when it comes close) this often; misses
 * its aim by up to this much (rad) */
export interface SonOpts { reacao?: readonly [number, number]; acerto?: number; esconde?: number; atira?: number; mira?: number }
export const SON_ACERTO = 0.7, SON_REACAO: readonly [number, number] = [0.5, 1];
const MEDIANO: Required<SonOpts> = { reacao: SON_REACAO, acerto: SON_ACERTO, esconde: 0.35, atira: 0.6, mira: 0.25 };
const GIRO_SON = 9;
/** how far the point (x, z) is from the segment a-b */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, u = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(ax + dx * u - x, az + dz * u - z);
}

interface Alvo { kind: 'container' | 'medkit' | 'keys' | 'door' | 'exit' | 'wander' | 'mate' | 'corpse' | 'locker'; id: number | string; at: P3; look: P3 }

/**
 * The dreamer bot, a middling player: searches the nearest drawers and cupboards for keys, takes keys lying on the
 * floor, puts them in a door, runs out once the doors open. When a nightmare comes (it takes a moment to notice) it
 * runs from it by a way that does not pass it, through barricades it drops behind itself; or it hides in a locker
 * near by while unseen, or shoots it when it comes close. When things are quiet it heals itself with a medkit, heals a
 * hurt teammate or helps a fallen one up. It answers the skill checks a little late, and not always right.
 */
export class BotSonhador {
  private o: Required<SonOpts>;
  private path: P3[] = []; private goal: P3 | null = null; private planT = -99; private n = 0;
  private threat: (P3 & { t: number; id: string }) | null = null;
  /** when it last was in danger (near, or seen near, or looking its way): what it runs from */
  private dangerT = -99;
  /** the current encounter with a nightmare: when it reacts, and what it means to do */
  private enc = false; private reactAt = 0; private hidePlan = false; private shootPlan = false; private aimErr = 0; private hidT = -99;
  private alvo: Alvo | null = null; private skip = new Set<number>(); private trying = 0;
  private stuck = 0; private lx = NaN; private lz = NaN; private sideT = 0; private sideDir = 1;
  private skillId = 0; private skillAt = 0; private skillOk = false;
  constructor(readonly id: string, private rnd: () => number, opts: SonOpts = {}) { this.o = { ...MEDIANO, ...opts }; }

  think(mt: Match): Input {
    const i = noInput(), me = mt.players.get(this.id), s = me?.son;
    if (!me || !s) return i;
    const b = me.body, t = mt.time;
    i.yaw = b.yaw;
    if (s.life !== 'vivo' || s.caught || s.held > 0) { this.enc = false; return i; }

    // the skill check: answered a little late, and right most of the time
    if (s.skill) {
      if (s.skill.id !== this.skillId) { this.skillId = s.skill.id; this.skillAt = this.between(this.o.reacao); this.skillOk = this.rnd() < this.o.acerto; }
      if (s.skill.t >= this.skillAt) { i.skillId = s.skill.id; i.skillOk = this.skillOk; }
    }

    if (this.n++ % 5 === 0) this.perceive(mt, me);
    const fresh = !!this.threat && t - this.dangerT < SON_FOGE;
    if (fresh && !this.enc) {
      this.enc = true; this.reactAt = t + this.between(this.o.reacao);
      this.hidePlan = t - this.hidT > 20 && this.rnd() < this.o.esconde; this.shootPlan = this.rnd() < this.o.atira;
      this.aimErr = (this.rnd() * 2 - 1) * this.o.mira;
    } else if (!fresh) this.enc = false;
    const alert = fresh && t >= this.reactAt;
    const pes = this.threat ? mt.players.get(this.threat.id) : undefined;

    // in a locker: out once it is quiet (before it shows)
    if (s.hide) {
      if (s.hide.mode === 'dentro' && ((!this.threat || t - this.threat.t > 6) || s.hide.hidden > EXPOSE_TIME - 2)) { i.interactPressed = true; this.hidT = t; }
      return i;
    }

    const exit = mt.doors.open ? this.nearestExit(mt, b) : null;
    const fleeing = alert && !(exit && Math.hypot(exit.x - b.x, exit.z - b.z) < Math.hypot(exit.x - this.threat!.x, exit.z - this.threat!.z));
    const gun = s.inv.gun;
    let act = false;

    if (fleeing && pes) {
      const d = Math.hypot(pes.body.x - b.x, pes.body.z - b.z);
      const seesMe = this.seenBy(mt, pes, b);
      // a locker near by, while it has not seen it
      if (this.hidePlan && (seesMe || d < 3)) this.hidePlan = false;
      if (this.hidePlan && this.alvo?.kind !== 'locker') { const l = this.nearLocker(mt, b); if (l) this.setAlvo({ kind: 'locker', id: l.id, at: l.at, look: l.look }); else this.hidePlan = false; }
      if (this.hidePlan && this.alvo?.kind === 'locker') act = this.work(mt, me, i, this.alvo);
      // the gun, when it comes close and in the open
      else if (this.shootPlan && gun.loaded > 0 && gun.reloading <= 0 && d < 5.5 && !(pes.pes!.stun > 0)
        && mt.nav.los({ x: b.x, y: b.y + 1.4, z: b.z }, { x: pes.body.x, y: pes.body.y + 1.2, z: pes.body.z })) {
        act = true; this.path = [];
        const want = yawTo(pes.body.x - b.x, pes.body.z - b.z) + this.aimErr, dd = wrap(want - b.yaw), max = GIRO_SON / 60;
        i.yaw = b.yaw + Math.max(-max, Math.min(max, dd));
        if (Math.abs(dd) < 0.04) { i.firePressed = true; this.shootPlan = false; }
      } else {
        if (this.alvo && this.alvo.kind !== 'exit') { this.alvo = null; this.path = []; }
        if (!this.path.length || t - this.planT > 1) { this.path = this.escapeRoute(mt, b, this.threat!) ?? []; this.planT = t; }
        i.run = true;
        if (this.dropPallet(mt, me, pes.body)) i.interactPressed = true;
      }
    } else {
      // quiet: heal with the medkit, standing still
      const quiet = !this.threat || t - this.threat.t > SOSSEGO;
      if (quiet && !exit && s.hp < SON_HP && s.inv.medkit > 0) { i.heal = true; this.path = []; return i; }
      if (gun.loaded === 0 && gun.reserve > 0 && gun.reloading <= 0) i.reloadPressed = true;
      this.choose(mt, me, exit, quiet);
      act = this.work(mt, me, i, this.alvo!);
    }

    if (!act) {
      while (this.path.length > 1 && Math.hypot(b.x - this.path[0].x, b.z - this.path[0].z) < 0.45) this.path.shift();
      if (this.path.length === 1 && Math.hypot(b.x - this.path[0].x, b.z - this.path[0].z) < 0.3) this.path = [];
      const aim = this.path[0] ?? null;
      if (aim) {
        const d = wrap(yawTo(aim.x - b.x, aim.z - b.z) - b.yaw), max = GIRO_SON / 60;
        i.yaw = b.yaw + Math.max(-max, Math.min(max, d));
        if (Math.abs(d) < (Math.hypot(aim.x - b.x, aim.z - b.z) < 1.5 ? 0.45 : 1.2)) i.mz = 1;
      }
    }

    // stuck on a window or a fallen barricade: E to get over; else a step aside
    if (i.mz > 0 && !b.vault) {
      const moved = Number.isNaN(this.lx) ? 1 : Math.hypot(b.x - this.lx, b.z - this.lz);
      this.stuck = moved < 0.01 ? this.stuck + 1 / 60 : Math.max(0, this.stuck - 1 / 30);
      if (this.stuck > 0.5) {
        const f = me.aux.focus;
        if (f?.type === 'window' || (f?.type === 'pallet' && mt.map.pallets[f.id as number].state === 'down')) i.interactPressed = true;
        this.stuck = 0; this.sideT = 0.5; this.sideDir = this.rnd() < 0.5 ? -1 : 1; this.planT = -99;
      }
    } else this.stuck = 0;
    this.lx = b.x; this.lz = b.z;
    if (this.sideT > 0 && !act) { this.sideT -= 1 / 60; i.mx = this.sideDir; }
    return i;
  }

  private between(r: readonly [number, number]) { return r[0] + this.rnd() * (r[1] - r[0]); }
  private setAlvo(a: Alvo) { this.alvo = a; this.trying = 0; this.path = []; this.goal = null; }

  /** Goes to the target; there, faces it and uses it (E held, or pressed). True while standing at it. */
  private work(mt: Match, me: MPlayer, i: Input, a: Alvo): boolean {
    const b = me.body, s = me.son!, t = mt.time;
    if (a.kind === 'mate') { const q = mt.players.get(a.id as string)!.body; a.at = a.look = { x: q.x, y: q.y, z: q.z }; }
    const range = a.kind === 'door' ? 1.6 : a.kind === 'keys' || a.kind === 'mate' || a.kind === 'corpse' ? 1.2 : 1.45;
    if (a.kind !== 'exit' && a.kind !== 'wander' && Math.hypot(a.look.x - b.x, a.look.z - b.z) < range && Math.abs(a.at.y - b.y) < 1) {
      this.path = [];
      const d = wrap(yawTo(a.look.x - b.x, a.look.z - b.z) - b.yaw), max = GIRO_SON / 60;
      i.yaw = b.yaw + Math.max(-max, Math.min(max, d));
      if (Math.abs(d) < 0.35) {
        const press = a.kind === 'keys' || a.kind === 'medkit' || a.kind === 'locker';
        if (press) i.interactPressed = this.trying === 0 || this.trying > 0.5; else i.interact = true;
        this.trying += 1 / 60;
        if (s.action) this.trying = Math.min(this.trying, 0.1);
        if (this.trying > 3) { if (a.kind === 'container') this.skip.add(a.id as number); this.alvo = null; this.trying = 0; this.hidePlan = false; }
      }
      return true;
    }
    if (this.goal !== a.at || a.kind === 'mate') { if (this.goal !== a.at && a.kind !== 'mate') this.path = []; this.goal = a.at; }
    if (!this.path.length || t - this.planT > (a.kind === 'mate' ? 1 : 5)) {
      this.path = route(mt, b, a.at); this.planT = t;
      if (!this.path.length) { if (a.kind === 'container') this.skip.add(a.id as number); if (a.kind !== 'exit' && a.kind !== 'door') this.alvo = null; }
    }
    if (a.kind === 'wander' && this.path.length === 0) this.alvo = null;
    return false;
  }

  /** a nightmare seen (anywhere but straight behind, in the open) or felt near */
  private perceive(mt: Match, me: MPlayer) {
    const b = me.body, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    for (const p of mt.players.values()) {
      if (!p.pes || Math.abs(p.body.y - b.y) > 1.5) continue;
      const dx = p.body.x - b.x, dz = p.body.z - b.z, d = Math.hypot(dx, dz);
      const sees = d < SON_VE && (d < 1e-3 || (dx * fx + dz * fz) / d > -0.5)
        && mt.nav.los({ x: b.x, y: b.y + 1.5, z: b.z }, { x: p.body.x, y: p.body.y + 1.5, z: p.body.z });
      if (!(sees || d < SON_SENTE)) continue;
      this.threat = { x: p.body.x, y: p.body.y, z: p.body.z, t: mt.time, id: p.id };
      // far off and looking elsewhere, it is only somewhere to keep away from
      if (d < SON_SENTE || d < SON_PERTO || this.seenBy(mt, p, b)) this.dangerT = mt.time;
      return;
    }
  }
  /** does that nightmare have it in front of it, in the open? */
  private seenBy(mt: Match, p: MPlayer, b: P3) {
    const q = p.body, dx = b.x - q.x, dz = b.z - q.z, d = Math.hypot(dx, dz) || 1;
    return (dx * -Math.sin(q.yaw) + dz * -Math.cos(q.yaw)) / d > 0.3 && mt.nav.los({ x: q.x, y: q.y + 1.5, z: q.z }, { x: b.x, y: b.y + 1.2, z: b.z });
  }
  /** a free locker within a few steps */
  private nearLocker(mt: Match, b: P3) {
    let best: { id: number; at: P3; look: P3 } | null = null, bd = 5;
    for (const l of mt.map.lockers) {
      if (l.level !== levelOf(b.y) || l.locked || mt.lockerHolder(l.id)) continue;
      const f = mt.lockerFront(l.id), d = Math.hypot(f.x - b.x, f.z - b.z);
      if (d < bd) { bd = d; best = { id: l.id, at: { x: f.x, y: f.y, z: f.z }, look: { x: l.cx + 0.5, y: f.y, z: l.cz + 0.5 } }; }
    }
    return best;
  }
  /** at a standing barricade with the nightmare on the other side: drop it */
  private dropPallet(mt: Match, me: MPlayer, th: P3) {
    const b = me.body, f = me.aux.focus;
    if (f?.type !== 'pallet' || Math.hypot(th.x - b.x, th.z - b.z) > 7) return false;
    const pl = mt.map.pallets[f.id as number];
    if (pl.state !== 'up') return false;
    const [c0x, c0z] = pl.cells[0], side = (p: P3) => (pl.alongX ? p.z - (c0z + 0.5) : p.x - (c0x + 0.5));
    const mine = side(b), its = side(th);
    return Math.abs(mine) > 0.1 && Math.sign(mine) !== Math.sign(its);
  }
  private nearestExit(mt: Match, b: P3): P3 | null {
    let best: P3 | null = null, bd = Infinity;
    for (const e of mt.exits()) { const d = Math.hypot(e.x - b.x, e.z - b.z) + (levelOf(b.y) === 0 ? 0 : 20); if (d < bd) { bd = d; best = { x: e.x, y: 0, z: e.z }; } }
    return best;
  }
  /** what to do now: out; when quiet, a teammate down or hurt; a door with keys in hand, keys on the floor, a medkit,
   * the nearest drawer (away from where the nightmare was), else a walk */
  private choose(mt: Match, me: MPlayer, exit: P3 | null, quiet: boolean) {
    const b = me.body, s = me.son!, m = mt.map, lvl = levelOf(b.y), a = this.alvo;
    const keysOut = s.inv.keys > 0 && !mt.doors.spikes;
    const mate = (id: string) => mt.players.get(id)?.son;
    const still = a && (
      a.kind === 'exit' ? !!exit
      : exit ? false
      : a.kind === 'corpse' ? mate(a.id as string)?.life === 'morto' && quiet
      : a.kind === 'mate' ? mate(a.id as string)?.life === 'vivo' && !mate(a.id as string)?.hide && mate(a.id as string)!.hp < SON_HP && quiet
      : a.kind === 'door' ? keysOut && !mt.doors.open
      : a.kind === 'keys' ? mt.dropped.some((d) => d.id === a.id)
      : a.kind === 'medkit' ? m.containers[a.id as number].loot === 'medkit' && s.inv.medkit === 0
      : a.kind === 'container' ? !m.containers[a.id as number].searched && !keysOut
      : a.kind === 'locker' ? false
      : !keysOut);
    if (still) return;
    this.trying = 0; this.path = [];
    // where it last saw the nightmare is somewhere to keep away from for a while
    const th = this.threat && mt.time - this.threat.t < SON_EVITA ? this.threat : null;
    const risky = (x: number, y: number, z: number) => !!th && Math.abs(th.y - y) < 1.5 && (Math.hypot(x - th.x, z - th.z) < 12 || segDist(th.x, th.z, b.x, b.z, x, z) < 7);
    const cost = (x: number, y: number, z: number) => Math.hypot(x - b.x, z - b.z) + Math.abs(levelOf(y) - lvl) * 25 + (risky(x, y, z) ? 60 : 0);
    const P = (x: number, y: number, z: number): P3 => ({ x, y, z });
    if (exit) { this.setAlvo({ kind: 'exit', id: 0, at: exit, look: exit }); return; }
    if (quiet) {
      for (const q of mt.players.values()) {
        const o = q.son; if (!o || q === me) continue;
        if (o.life === 'morto' && o.corpse && Math.abs(o.corpse.y - b.y) < 1 && cost(o.corpse.x, o.corpse.y, o.corpse.z) < 30) { const p = P(o.corpse.x, o.corpse.y, o.corpse.z); this.setAlvo({ kind: 'corpse', id: q.id, at: p, look: p }); return; }
        if (o.life === 'vivo' && !o.hide && o.hp < SON_HP && Math.abs(q.body.y - b.y) < 1 && cost(q.body.x, q.body.y, q.body.z) < 15) { const p = P(q.body.x, q.body.y, q.body.z); this.setAlvo({ kind: 'mate', id: q.id, at: p, look: p }); return; }
      }
    }
    if (keysOut) {
      const ds = mt.exits().map((e, k) => ({ k, e, c: cost(e.x, 0, e.z) })).sort((p, q) => p.c - q.c)[0];
      if (ds) { const e = mt.map[ds.k === 0 ? 'exit' : 'exit2']!; this.setAlvo({ kind: 'door', id: ds.k, at: P(ds.e.x, 0, ds.e.z), look: P(e.cx + 0.5, 0, e.cz + 0.5) }); return; }
    }
    const k = mt.dropped.map((d) => ({ d, c: cost(d.x, d.y, d.z) })).sort((p, q) => p.c - q.c)[0];
    // keys on the floor: near ones first; far ones once there is no drawer left to search
    if (k && (k.c < 40 || !m.containers.some((x) => !x.searched))) { const p = P(k.d.x, k.d.y, k.d.z); this.setAlvo({ kind: 'keys', id: k.d.id, at: p, look: p }); return; }
    if (s.inv.medkit === 0) {
      const mk = m.containers.filter((x) => x.searched && x.loot === 'medkit').map((x) => ({ x, c: cost(x.cx + 0.5, x.level * H, x.cz + 0.5) })).sort((p, q) => p.c - q.c)[0];
      if (mk && mk.c < (s.hp < SON_HP ? 40 : 15)) { const p = P(mk.x.cx + 0.5, mk.x.level * H, mk.x.cz + 0.5); this.setAlvo({ kind: 'medkit', id: mk.x.id, at: p, look: p }); return; }
    }
    // the drawers it gave up on get another go once there is nothing else
    if (this.skip.size && !m.containers.some((x) => !x.searched && !this.skip.has(x.id))) this.skip.clear();
    const c = m.containers.filter((x) => !x.searched && !this.skip.has(x.id)).map((x) => ({ x, c: cost(x.cx + 0.5, x.level * H, x.cz + 0.5) })).sort((p, q) => p.c - q.c)[0];
    // the drawers left are all where the nightmare is: keep away for now, somewhere else
    if (c && !(th && risky(c.x.cx + 0.5, c.x.level * H, c.x.cz + 0.5))) { const p = P(c.x.cx + 0.5, c.x.level * H, c.x.cz + 0.5); this.setAlvo({ kind: 'container', id: c.x.id, at: p, look: p }); return; }
    for (let n = 0; n < 60; n++) {
      const cx = Math.floor(this.rnd() * W), cz = Math.floor(this.rnd() * W);
      if (m.cells[lvl][idx(cx, cz)] !== FLOOR || (th && Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) < 15)) continue;
      const p = P(cx + 0.5, lvl * H, cz + 0.5); this.setAlvo({ kind: 'wander', id: 0, at: p, look: p }); return;
    }
    const p = P(b.x, b.y, b.z); this.setAlvo({ kind: 'wander', id: 0, at: p, look: p });
  }
  /** somewhere away from the nightmare, by a way that does not run past it (through a barricade, if there is one) */
  private escapeRoute(mt: Match, b: P3, th: P3): P3[] | null {
    const m = mt.map, lvl = levelOf(b.y), ad = Math.hypot(b.x - th.x, b.z - th.z) || 1;
    const pallets = m.pallets.filter((pl) => pl.level === lvl && pl.state === 'up').flatMap((pl) => pl.cells);
    let best: P3[] | null = null, bs = -Infinity, worst: P3[] | null = null, ws = -Infinity;
    for (let k = 0; k < 24; k++) {
      const a = this.rnd() * Math.PI * 2, r = 8 + this.rnd() * 18, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      const cx = Math.floor(x), cz = Math.floor(z);
      if (cx < 0 || cz < 0 || cx >= W || cz >= W || m.cells[lvl][idx(cx, cz)] !== FLOOR) continue;
      if (Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) < ad + 4) continue;
      const path = route(mt, b, { x: cx + 0.5, y: lvl * H, z: cz + 0.5 });
      if (!path.length) continue;
      // the first steps must not close on it (sideways is fine), and never run right past it
      let near = ad, px = b.x, pz = b.z, run = 0, pallet = false;
      for (const w of path) {
        near = Math.min(near, segDist(th.x, th.z, px, pz, w.x, w.z));
        if (!pallet) for (const [qx, qz] of pallets) if (segDist(qx + 0.5, qz + 0.5, px, pz, w.x, w.z) < 0.8) { pallet = true; break; }
        run += Math.hypot(w.x - px, w.z - pz); px = w.x; pz = w.z; if (run > 12) break;
      }
      const close = ad - near;
      // cornered: the least bad way out, past it if need be
      const any = Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) + near * 2;
      if (any > ws) { ws = any; worst = path; }
      if (near < Math.min(2.5, ad - 0.5)) continue;
      const sc = Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) - path.length * 0.3 - close * 8 + (pallet ? 6 : 0);
      if (sc > bs) { bs = sc; best = path; }
    }
    return best ?? worst;
  }
}
