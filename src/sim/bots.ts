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
