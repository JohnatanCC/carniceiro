import { noInput, type Input } from './game';
import type { Match, MPlayer } from './match';
import type { P3 } from './nav';
import { FLOOR, H, W, idx, levelOf } from './map';

/**
 * Bots: players the host's computer plays. Each one only produces an Input per fixed step, like a person at the keys
 * would, so the match treats it as anyone else (the guests see it move, strike and fall the same way).
 */

/** how far the nightmare sees (in front, in the open), hears a dreamer running, hears one anyway (m); how long it remembers */
export const BOT_VE = 22, BOT_OUVE_CORRENDO = 16, BOT_OUVE_PERTO = 4.5, BOT_MEMORIA = 7;
/** how fast it turns (rad/s): a person's mouse, not a turret */
const GIRO = 7;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

interface Seen extends P3 { t: number; id: string }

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
      this.path = mt.nav.findPath(b, this.goal) ?? []; this.planT = t;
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
      // turn on the spot when facing away, then walk
      if (Math.abs(d) < 1.2) i.mz = 1;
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
      const hears = d < BOT_OUVE_PERTO || (p.body.running && d < BOT_OUVE_CORRENDO);
      if (!(sees || hears) || d >= bd) continue;
      bd = d; vis = sees; best = { x: p.body.x, y: p.body.y, z: p.body.z, t: mt.time, id: p.id };
    }
    this.visible = vis;
    if (best) this.seen = best;
  }
  /** somewhere to look: a container or a locker (where dreamers go), else any floor cell */
  private wander(mt: Match, b: P3): P3 {
    const m = mt.map, lvl = levelOf(b.y);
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
/** how long it keeps away from where it last saw one (s) */
export const SON_EVITA = 25;
/** a middling player: gets a skill check right this often, and answers it this many seconds in */
export const SON_ACERTO = 0.7, SON_REACAO: readonly [number, number] = [0.5, 1];
const GIRO_SON = 9;
/** how far the point (x, z) is from the segment a-b */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, u = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(ax + dx * u - x, az + dz * u - z);
}

interface Alvo { kind: 'container' | 'keys' | 'door' | 'exit' | 'wander'; id: number; at: P3; look: P3 }

/**
 * The dreamer bot: searches the nearest drawers and cupboards for keys, takes keys lying on the floor, puts them in a
 * door, runs out once the doors open; runs away from a nightmare it sees or feels near. It answers the skill checks
 * like a middling player: late-ish and not always right.
 */
export class BotSonhador {
  private path: P3[] = []; private goal: P3 | null = null; private planT = -99; private n = 0;
  private threat: (P3 & { t: number }) | null = null;
  private alvo: Alvo | null = null; private skip = new Set<number>(); private trying = 0;
  private stuck = 0; private lx = NaN; private lz = NaN; private sideT = 0; private sideDir = 1;
  private skillId = 0; private skillAt = 0; private skillOk = false;
  constructor(readonly id: string, private rnd: () => number) {}

  think(mt: Match): Input {
    const i = noInput(), me = mt.players.get(this.id), s = me?.son;
    if (!me || !s) return i;
    const b = me.body, t = mt.time;
    i.yaw = b.yaw;
    if (s.life !== 'vivo' || s.hide || s.caught || s.held > 0) return i;

    // the skill check: answered a little late, and right most of the time
    if (s.skill) {
      if (s.skill.id !== this.skillId) { this.skillId = s.skill.id; this.skillAt = SON_REACAO[0] + this.rnd() * (SON_REACAO[1] - SON_REACAO[0]); this.skillOk = this.rnd() < SON_ACERTO; }
      if (s.skill.t >= this.skillAt) { i.skillId = s.skill.id; i.skillOk = this.skillOk; }
    }

    if (this.n++ % 5 === 0) this.perceive(mt, me);
    const exit = mt.doors.open ? this.nearestExit(mt, b) : null;
    const fleeing = !!this.threat && t - this.threat.t < SON_FOGE
      && !(exit && Math.hypot(exit.x - b.x, exit.z - b.z) < Math.hypot(exit.x - this.threat.x, exit.z - this.threat.z));

    let aim: P3 | null = null, act = false;
    if (fleeing) {
      if (this.alvo) { this.alvo = null; this.path = []; }
      if (!this.path.length || t - this.planT > 1) { this.path = this.escapeRoute(mt, b, this.threat!) ?? []; this.planT = t; }
      i.run = true;
    } else {
      this.choose(mt, me, exit);
      const a = this.alvo!;
      if (a.kind === 'exit') i.run = true;
      const range = a.kind === 'door' ? 1.6 : a.kind === 'keys' ? 1.3 : 1.45;
      if (a.kind !== 'exit' && a.kind !== 'wander' && Math.hypot(a.look.x - b.x, a.look.z - b.z) < range && Math.abs(a.at.y - b.y) < 1) {
        // there: face it and hold E (a press for keys on the floor)
        act = true; this.path = [];
        const d = wrap(yawTo(a.look.x - b.x, a.look.z - b.z) - b.yaw), max = GIRO_SON / 60;
        i.yaw = b.yaw + Math.max(-max, Math.min(max, d));
        if (Math.abs(d) < 0.35) {
          if (a.kind === 'keys') i.interactPressed = true; else i.interact = true;
          this.trying += 1 / 60;
          if (s.action) this.trying = 0;
          if (this.trying > 3) { if (a.kind === 'container') this.skip.add(a.id); this.alvo = null; this.trying = 0; }
        }
      } else {
        if (this.goal !== a.at) { this.goal = a.at; this.path = []; }
        if (!this.path.length || t - this.planT > 5) {
          this.path = mt.nav.findPath(b, a.at) ?? []; this.planT = t;
          if (!this.path.length && a.kind === 'container') { this.skip.add(a.id); this.alvo = null; }
          if (!this.path.length && a.kind === 'wander') this.alvo = null;
        }
        if (a.kind === 'wander' && this.path.length === 0) this.alvo = null;
      }
    }

    if (!act) {
      while (this.path.length > 1 && Math.hypot(b.x - this.path[0].x, b.z - this.path[0].z) < 0.45) this.path.shift();
      if (this.path.length === 1 && Math.hypot(b.x - this.path[0].x, b.z - this.path[0].z) < 0.3) this.path = [];
      aim = this.path[0] ?? null;
      if (aim) {
        const d = wrap(yawTo(aim.x - b.x, aim.z - b.z) - b.yaw), max = GIRO_SON / 60;
        i.yaw = b.yaw + Math.max(-max, Math.min(max, d));
        if (Math.abs(d) < 1.2) i.mz = 1;
      }
    }

    // stuck on a window or a pallet: E to get over; else a step aside
    if (i.mz > 0 && !b.vault) {
      const moved = Number.isNaN(this.lx) ? 1 : Math.hypot(b.x - this.lx, b.z - this.lz);
      this.stuck = moved < 0.01 ? this.stuck + 1 / 60 : Math.max(0, this.stuck - 1 / 30);
      if (this.stuck > 0.5) {
        const f = me.aux.focus?.type;
        if (f === 'window' || f === 'pallet') i.interactPressed = true;
        this.stuck = 0; this.sideT = 0.5; this.sideDir = this.rnd() < 0.5 ? -1 : 1; this.planT = -99;
      }
    } else this.stuck = 0;
    this.lx = b.x; this.lz = b.z;
    if (this.sideT > 0 && !act) { this.sideT -= 1 / 60; i.mx = this.sideDir; }
    return i;
  }

  /** a nightmare seen (anywhere but straight behind, in the open) or felt near */
  private perceive(mt: Match, me: MPlayer) {
    const b = me.body, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    for (const p of mt.players.values()) {
      if (!p.pes || Math.abs(p.body.y - b.y) > 1.5) continue;
      const dx = p.body.x - b.x, dz = p.body.z - b.z, d = Math.hypot(dx, dz);
      const sees = d < SON_VE && (d < 1e-3 || (dx * fx + dz * fz) / d > -0.5)
        && mt.nav.los({ x: b.x, y: b.y + 1.5, z: b.z }, { x: p.body.x, y: p.body.y + 1.5, z: p.body.z });
      if (sees || d < SON_SENTE) { this.threat = { x: p.body.x, y: p.body.y, z: p.body.z, t: mt.time }; return; }
    }
  }
  private nearestExit(mt: Match, b: P3): P3 | null {
    let best: P3 | null = null, bd = Infinity;
    for (const e of mt.exits()) { const d = Math.hypot(e.x - b.x, e.z - b.z) + (levelOf(b.y) === 0 ? 0 : 20); if (d < bd) { bd = d; best = { x: e.x, y: 0, z: e.z }; } }
    return best;
  }
  /** what to do now: out, a door with the keys in hand, keys on the floor, the nearest drawer, else a walk */
  private choose(mt: Match, me: MPlayer, exit: P3 | null) {
    const b = me.body, s = me.son!, m = mt.map, lvl = levelOf(b.y), a = this.alvo;
    const still = a && (
      a.kind === 'exit' ? !!exit
      : a.kind === 'door' ? s.inv.keys > 0 && !mt.doors.open && !mt.doors.spikes
      : a.kind === 'keys' ? mt.dropped.some((d) => d.id === a.id) && !exit
      : a.kind === 'container' ? !m.containers[a.id].searched && !exit && !(s.inv.keys > 0 && !mt.doors.spikes)
      : !exit && !(s.inv.keys > 0 && !mt.doors.spikes));
    if (still) return;
    this.trying = 0; this.path = [];
    // where it last saw the nightmare is somewhere to keep away from for a while
    const th = this.threat && mt.time - this.threat.t < SON_EVITA ? this.threat : null;
    const cost = (x: number, y: number, z: number) => Math.hypot(x - b.x, z - b.z) + Math.abs(levelOf(y) - lvl) * 25
      + (th && Math.abs(th.y - y) < 1.5 && (Math.hypot(x - th.x, z - th.z) < 12 || segDist(th.x, th.z, b.x, b.z, x, z) < 7) ? 60 : 0);
    if (exit) { this.alvo = { kind: 'exit', id: 0, at: exit, look: exit }; return; }
    if (s.inv.keys > 0 && !mt.doors.spikes) {
      const ds = mt.exits().map((e, k) => ({ k, e, c: cost(e.x, 0, e.z) })).sort((p, q) => p.c - q.c)[0];
      if (ds) { const e = mt.map[ds.k === 0 ? 'exit' : 'exit2']!; this.alvo = { kind: 'door', id: ds.k, at: { x: ds.e.x, y: 0, z: ds.e.z }, look: { x: e.cx + 0.5, y: 0, z: e.cz + 0.5 } }; return; }
    }
    const k = mt.dropped.map((d) => ({ d, c: cost(d.x, d.y, d.z) })).sort((p, q) => p.c - q.c)[0];
    if (k && k.c < 40) { const p = { x: k.d.x, y: k.d.y, z: k.d.z }; this.alvo = { kind: 'keys', id: k.d.id, at: p, look: p }; return; }
    const c = m.containers.filter((x) => !x.searched && !this.skip.has(x.id)).map((x) => ({ x, c: cost(x.cx + 0.5, x.level * H, x.cz + 0.5) })).sort((p, q) => p.c - q.c)[0];
    if (c) { const p = { x: c.x.cx + 0.5, y: c.x.level * H, z: c.x.cz + 0.5 }; this.alvo = { kind: 'container', id: c.x.id, at: p, look: p }; return; }
    for (let n = 0; n < 60; n++) {
      const cx = Math.floor(this.rnd() * W), cz = Math.floor(this.rnd() * W);
      if (m.cells[lvl][idx(cx, cz)] === FLOOR) { const p = { x: cx + 0.5, y: lvl * H, z: cz + 0.5 }; this.alvo = { kind: 'wander', id: 0, at: p, look: p }; return; }
    }
    const p = { x: b.x, y: b.y, z: b.z }; this.alvo = { kind: 'wander', id: 0, at: p, look: p };
  }
  /** somewhere away from the nightmare, by a way that does not run past it */
  private escapeRoute(mt: Match, b: P3, th: P3): P3[] | null {
    const m = mt.map, lvl = levelOf(b.y), ad = Math.hypot(b.x - th.x, b.z - th.z) || 1;
    let best: P3[] | null = null, bs = -Infinity, worst: P3[] | null = null, ws = -Infinity;
    for (let k = 0; k < 24; k++) {
      const a = this.rnd() * Math.PI * 2, r = 8 + this.rnd() * 18, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      const cx = Math.floor(x), cz = Math.floor(z);
      if (cx < 0 || cz < 0 || cx >= W || cz >= W || m.cells[lvl][idx(cx, cz)] !== FLOOR) continue;
      if (Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) < ad + 4) continue;
      const path = mt.nav.findPath(b, { x: cx + 0.5, y: lvl * H, z: cz + 0.5 });
      if (!path || !path.length) continue;
      // the first steps must not close on it (sideways is fine), and never run right past it
      let near = ad, px = b.x, pz = b.z, run = 0;
      for (const w of path) { near = Math.min(near, segDist(th.x, th.z, px, pz, w.x, w.z)); run += Math.hypot(w.x - px, w.z - pz); px = w.x; pz = w.z; if (run > 12) break; }
      const close = ad - near;
      // cornered: the least bad way out, past it if need be
      const any = Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) + near * 2;
      if (any > ws) { ws = any; worst = path; }
      if (near < Math.min(2.5, ad - 0.5)) continue;
      const sc = Math.hypot(cx + 0.5 - th.x, cz + 0.5 - th.z) - path.length * 0.3 - close * 8;
      if (sc > bs) { bs = sc; best = path; }
    }
    return best ?? worst;
  }
}
