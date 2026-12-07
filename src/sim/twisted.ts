import { GameMap, H, W, idx, surface } from './map';
import type { P3 } from './nav';
import type { Rng } from './rng';
import type { Arena, Target } from './arena';
import type { Noise } from './monster';

/**
 * O Retorcido: distorted sleepers lying on the floor of classrooms. Getting close wakes them; they chase,
 * and once shot they back off and weave sideways until they see an opening to lunge. They never die:
 * at 0 HP they stay down for two minutes, then get up whole.
 */
export const TWISTED_HP = 40, KO_TIME = 120, PER_FLOOR = 4;
export const WAKE_R = 4, WAKE_SNEAK = 2, WAKE_TIME = 1, LOUD_R = 20, RISE_TIME = 1.5;
export const SP_CHASE = 3.6, SP_RECOIL = 2.6, SP_DODGE = 2.4, SP_LUNGE = 7, SP_HOME = 1.6;
export const RECOIL_TIME = 0.6, DODGE_MIN = 1.5, DODGE_MAX = 4, DODGE_R0 = 3, DODGE_R1 = 5, DODGE_REACT = 0.25;
export const WINDUP = 0.4, LUNGE_LEN = 4, LUNGE_FROM = 2.8, HIT_R = 1, RECOVER_HIT = 2.5, RECOVER_MISS = 1;
/**
 * The reap, his close attack: within SLASH_FROM he rears the blade back, aiming for SLASH_AIM s, and at SLASH_WIND s
 * cuts whoever is within SLASH_R in front of him (SLASH_COS: the cosine of half the arc); the move ends at SLASH_TIME.
 */
export const SLASH_FROM = 1.8, SLASH_R = 1.6, SLASH_AIM = 0.15, SLASH_WIND = 0.35, SLASH_TIME = 0.6, SLASH_COS = 0.5, RECOVER_SLASH_HIT = 1.5, RECOVER_SLASH_MISS = 0.9;
/** seconds without seeing the player before a chaser gives up and goes back to his spot */
export const GIVE_UP = 7;
/** after a dreamer, it screams every CRY_MIN..CRY_MAX s (so it is heard coming), and not sooner than CRY_BACK s after it takes up the chase again */
export const CRY_MIN = 2.2, CRY_MAX = 4.2, CRY_BACK = 1.2;
/**
 * A Lâmina Mortal: a Retorcido with blades where the hands should be. Twice the life, and every hit of hers takes 2 bars.
 * Hurt down to FLEE_AT or less she runs from the dreamers at SP_FLEE; once none has seen her within FLEE_FAR m for
 * FLEE_REST s she lies down where she is and mends REGEN life a second until whole, then gets up. Come close and she rises early.
 */
export const LAMINA_HP = 80, LAMINA_DMG = 2, FLEE_AT = 40, SP_FLEE = 5, FLEE_FAR = 9, FLEE_REST = 3, REGEN = 6;
/** a dreamer who stays within CORNER_R m of her, in sight, for CORNER_TIME s of her flight has her cornered: she turns and fights */
export const CORNER_R = 3.5, CORNER_TIME = 2.5;
export type TKind = 'retorcido' | 'lamina';
/** the order is the wire format: new kinds go at the end */
export const TKINDS: TKind[] = ['retorcido', 'lamina'];
export const maxHp = (kind: TKind) => (kind === 'lamina' ? LAMINA_HP : TWISTED_HP);
const BODY = 0.3;

export type TState = 'asleep' | 'waking' | 'chase' | 'recoil' | 'dodge' | 'windup' | 'lunge' | 'recover' | 'down' | 'rising' | 'home' | 'ceifar' | 'flee' | 'rest';
export interface Twisted {
  id: number; kind: TKind; x: number; y: number; z: number; yaw: number; hp: number; state: TState; t: number;
  home: P3; homeYaw: number; path: P3[]; repath: number; lost: number;
  /** dodge: how long, which way round, seconds until the next side switch */
  dodgeFor: number; side: number; flip: number;
  /** lunge: direction and metres left; recover: how long; the reap: negative until the cut is made */
  lx: number; lz: number; left: number;
  stepAcc: number;
  /** the dreamer it is after (null: nobody) */
  target: string | null;
}

/** 4 of the rooms on each floor, picked by the seed; a free cell well away from the doors and the start. The last one of each floor (when it has more than one) is a Lâmina Mortal. */
export function twistedSpots(map: GameMap, R: Rng): { x: number; y: number; z: number; yaw: number; kind: TKind }[] {
  const out: { x: number; y: number; z: number; yaw: number; kind: TKind }[] = [];
  for (const level of [0, 1]) {
    const rooms = R.shuffle(map.zones.filter((z) => z.kind === 'room' && z.level === level));
    let n = 0;
    for (const z of rooms) {
      if (n >= PER_FLOOR) break;
      const free = (cx: number, cz: number) => z.free.includes(idx(cx, cz));
      const cells = z.free.filter((i) => {
        const cx = i % W, cz = Math.floor(i / W), x = cx + 0.5, zz = cz + 0.5;
        if (z.doors.some((d) => Math.hypot(d.cx + 0.5 - x, d.cz + 0.5 - zz) < 2.5)) return false;
        if (level === 0 && Math.hypot(x - map.spawn.x, zz - map.spawn.z) < 8) return false;
        return free(cx + 1, cz) && free(cx - 1, cz) && free(cx, cz + 1) && free(cx, cz - 1);
      });
      if (!cells.length) continue;
      const c = R.pick(cells);
      out.push({ x: (c % W) + 0.5, y: level * H, z: Math.floor(c / W) + 0.5, yaw: R.range(0, Math.PI * 2), kind: 'retorcido' });
      n++;
    }
    if (n > 1) out[out.length - 1].kind = 'lamina';
  }
  return out;
}

export class TwistedPack {
  list: Twisted[];
  constructor(private g: Arena, private R: Rng) {
    this.list = twistedSpots(g.map, R).map((s, id) => ({
      id, kind: s.kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, hp: maxHp(s.kind), state: 'asleep', t: 0,
      home: { x: s.x, y: s.y, z: s.z }, homeYaw: s.yaw, path: [], repath: 0, lost: 0,
      dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0, target: null,
    }));
    g.onShot = (hit) => { for (const e of this.list) if (e.state !== 'down') { const d = hit(e.x, e.z, e.y + 0.4); if (d > 0) this.hurt(e, d); } };
  }

  private set(e: Twisted, s: TState) { e.state = s; e.t = 0; }
  /** an event about `e`, saying where it is and what kind it is (the two kinds sound different) */
  private ev(type: string, e: Twisted) { this.g.emit(type, { id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z }); }
  /** seconds to each one's next scream, and how many it has screamed (the gaps vary, but the same in every copy of the game) */
  private cries = new Map<number, { left: number; n: number }>();
  private cry(e: Twisted, dt: number) {
    let c = this.cries.get(e.id); if (!c) this.cries.set(e.id, (c = { left: CRY_BACK + 0.3, n: 0 }));
    if (e.state !== 'chase' && e.state !== 'dodge') { c.left = Math.max(c.left, CRY_BACK); return; }
    c.left -= dt; if (c.left > 0) return;
    c.n++; const h = Math.sin(e.id * 12.9898 + c.n * 78.233) * 43758.5453;
    c.left = CRY_MIN + (CRY_MAX - CRY_MIN) * (h - Math.floor(h));
    this.ev('twistedCry', e);
  }
  /** The one it is after, while it can still be hurt (null: nobody). */
  private tgt(e: Twisted): Target | null { return e.target ? this.g.targets().find((t) => t.id === e.target) ?? null : null; }
  private distTo(e: Twisted, p: Target | null) { return p ? Math.hypot(p.x - e.x, p.z - e.z) : Infinity; }
  private same(e: Twisted, p: Target | null) { return !!p && Math.abs(p.y - e.y) < 1.3; }
  private seesT(e: Twisted, p: Target | null) { return !!p && this.same(e, p) && this.distTo(e, p) < 16 && this.g.nav.los(e, p); }
  private dist(e: Twisted) { return this.distTo(e, this.tgt(e)); }
  private sameLevel(e: Twisted) { return this.same(e, this.tgt(e)); }
  private sees(e: Twisted) { return this.seesT(e, this.tgt(e)); }
  /** Nothing in the way of a lunge, not even something low (a desk, a window sill, a barricade). */
  private clearRun(e: Twisted) { const p = this.tgt(e); return !!p && this.same(e, p) && Math.abs(e.y - p.y) < 0.05 && this.g.nav.walkLine(e, p); }
  /** The nearest one it sees, or (none in sight) the one it had, or the nearest on its floor. */
  private choose(e: Twisted) {
    let best: Target | null = null, bd = Infinity;
    for (const t of this.g.targets()) { const d = this.distTo(e, t); if (d < bd && this.seesT(e, t)) { bd = d; best = t; } }
    if (!best) best = this.tgt(e);
    if (!best) for (const t of this.g.targets()) { const d = this.distTo(e, t); if (d < bd && this.same(e, t)) { bd = d; best = t; } }
    e.target = best?.id ?? null;
  }
  /** Downed barricades on his level: he goes round them like a wall. */
  private avoid(e: Twisted) {
    const level = Math.round(e.y / H), cells = this.g.map.pallets.filter((q) => q.level === level && q.state === 'down').flatMap((q) => q.cells);
    return cells.length ? { level, cells } : undefined;
  }

  /** A loud noise (gunshot, glass, a failed check, a grabbing hand) wakes sleepers up to 20 m away. */
  hear(n: Noise) {
    if (n.radius < 28) return;
    for (const e of this.list) if (e.state === 'asleep' && Math.abs(n.y - e.y) < 1.3 && Math.hypot(n.x - e.x, n.z - e.z) <= Math.min(LOUD_R, n.radius)) this.wake(e);
  }
  hurt(e: Twisted, dmg: number) {
    if (e.state === 'down') return;
    const g = this.g;
    e.hp -= dmg; e.path = [];
    if (e.hp <= 0) { e.hp = 0; this.set(e, 'down'); this.ev('twistedDown', e); return; }
    this.ev('twistedHurt', e);
    if (e.kind === 'lamina' && e.hp <= FLEE_AT) { this.flee(e); return; }
    this.set(e, 'recoil');
  }
  private wake(e: Twisted) { this.set(e, 'waking'); this.ev('twistedWake', e); }

  update(dt: number) {
    const g = this.g;
    for (const e of this.list) {
      e.t += dt;
      if (e.state === 'asleep') {
        for (const t of g.targets()) if (this.same(e, t) && this.distTo(e, t) < (t.sneaking ? WAKE_SNEAK : WAKE_R) && g.nav.los(e, t)) { this.wake(e); e.target = t.id; break; }
        continue;
      }
      this.cry(e, dt);
      // a target gone (hidden, down, out) or a nearer one in sight while chasing: look again
      if (['chase', 'home', 'waking', 'rising'].includes(e.state) || !this.tgt(e)) this.choose(e);
      const p = this.tgt(e), d = this.dist(e);
      if (!p && e.state === 'ceifar') { this.set(e, 'recover'); e.left = RECOVER_SLASH_MISS; continue; }   // the target hid or was taken mid-reap: the swing is spent
      if (!p && ['dodge', 'windup', 'lunge'].includes(e.state)) { this.startChase(e); continue; }
      switch (e.state) {
        case 'waking': this.face(e, dt); if (e.t >= WAKE_TIME) this.startChase(e); break;
        case 'rising': if (e.t >= RISE_TIME) { if (this.sees(e)) this.startChase(e); else this.goHome(e); } break;
        case 'down': if (e.t >= KO_TIME) { e.hp = maxHp(e.kind); this.set(e, 'rising'); this.ev('twistedRise', e); } break;
        case 'chase': {
          if (this.sees(e)) e.lost = 0; else e.lost += dt;
          if (e.lost > GIVE_UP) {
            // a Lâmina Mortal still hurt mends where she stands before she goes back to sleep
            if (e.kind === 'lamina' && e.hp < maxHp(e.kind)) { e.path = []; this.set(e, 'rest'); this.ev('twistedRest', e); } else this.goHome(e);
            break;
          }
          if (d < SLASH_FROM && this.reach(e)) { this.slash(e); break; }
          if (d < LUNGE_FROM && this.sees(e) && this.clearRun(e)) { this.set(e, 'windup'); this.ev('twistedLunge', e); break; }
          e.repath -= dt;
          if (e.repath <= 0) { e.repath = 0.5; e.path = p ? g.nav.findPath(e, p, this.avoid(e)) ?? [] : []; }
          this.moveAlong(e, dt, SP_CHASE);
          break;
        }
        case 'home':
          if (this.sameLevel(e) && d < WAKE_R * 1.5 && this.sees(e)) { this.startChase(e); break; }
          if (this.moveAlong(e, dt, SP_HOME)) { e.yaw = e.homeYaw; this.set(e, 'asleep'); }
          break;
        case 'recoil': {
          if (!p) { if (e.t >= RECOIL_TIME) this.startChase(e); break; }
          const ax = (e.x - p.x) / (d || 1), az = (e.z - p.z) / (d || 1);
          this.step(e, ax, az, SP_RECOIL * dt, true);
          e.yaw = Math.atan2(-ax, -az);
          if (e.t >= RECOIL_TIME) { e.dodgeFor = this.R.range(DODGE_MIN, DODGE_MAX); e.side = this.R.next() < 0.5 ? 1 : -1; e.flip = this.R.range(0.5, 1.1); this.set(e, 'dodge'); }
          break;
        }
        case 'dodge': {
          if (!p) break;
          const gun = p.gun;
          this.face(e, dt);
          if (d < SLASH_FROM && this.reach(e)) { this.slash(e); break; }   // the dreamer walked into the blade
          if (!this.sees(e) && e.t > 1) { this.startChase(e); break; }
          const ax = (p.x - e.x) / (d || 1), az = (p.z - e.z) / (d || 1);
          const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), facing = -(ax * fx + az * fz);
          const opening = gun.reloading > 0 || gun.loaded === 0 || facing < 0.5 || e.t >= e.dodgeFor;
          if (e.t >= DODGE_REACT && opening && d <= LUNGE_LEN + HIT_R - 0.2 && this.sees(e) && this.clearRun(e)) { this.set(e, 'windup'); this.ev('twistedLunge', e); break; }
          // the player got away, or the time ran out with no clear run at him: chase along the paths again
          if (d > DODGE_R1 + 1.5 || e.t >= e.dodgeFor + 0.5) { this.startChase(e); break; }
          if ((e.flip -= dt) <= 0) { e.side = -e.side; e.flip = this.R.range(0.5, 1.1); }
          // sideways round the player, pulled back into the 3–5 m ring
          const radial = d < DODGE_R0 ? -1 : d > DODGE_R1 ? 1 : 0;
          let vx = -az * e.side + ax * radial, vz = ax * e.side + az * radial;
          const vl = Math.hypot(vx, vz); vx /= vl; vz /= vl;
          if (!this.step(e, vx, vz, SP_DODGE * dt, false)) { e.side = -e.side; e.flip = this.R.range(0.5, 1.1); }
          break;
        }
        case 'windup':
          this.face(e, dt * 3);
          if (e.t >= WINDUP && p) { const k = d || 1; e.lx = (p.x - e.x) / k; e.lz = (p.z - e.z) / k; e.left = LUNGE_LEN; e.yaw = Math.atan2(e.lx, e.lz); this.set(e, 'lunge'); }
          break;
        case 'lunge': {
          const mv = Math.min(e.left, SP_LUNGE * dt);
          const ok = this.step(e, e.lx, e.lz, mv, false); e.left -= mv;
          if (p && this.sameLevel(e) && this.dist(e) < HIT_R) { g.damage(p.id, this.dmg(e), e); this.ev('twistedHit', e); this.set(e, 'recover'); e.left = RECOVER_HIT; break; }
          if (!ok || e.left <= 0) { this.set(e, 'recover'); e.left = RECOVER_MISS; }
          break;
        }
        case 'ceifar':
          if (e.t < SLASH_AIM) this.face(e, dt * 2);
          if (e.left < 0 && e.t >= SLASH_WIND) {
            const ahead = p ? (Math.sin(e.yaw) * (p.x - e.x) + Math.cos(e.yaw) * (p.z - e.z)) / (d || 1) : -1;
            const hit = !!p && this.reach(e) && d < SLASH_R && ahead > SLASH_COS;
            if (hit) { g.damage(p!.id, this.dmg(e), e); this.ev('twistedHit', e); }
            e.left = hit ? RECOVER_SLASH_HIT : RECOVER_SLASH_MISS;
          }
          if (e.t >= SLASH_TIME) { const rest = Math.max(e.left, RECOVER_SLASH_MISS); this.set(e, 'recover'); e.left = rest; }
          break;
        case 'recover':
          if (e.t >= e.left) this.startChase(e);
          break;
        case 'flee': {
          // far: no dreamer on her floor sees her within FLEE_FAR
          let seen = false, pressed = false;
          for (const t of g.targets()) if (this.distTo(e, t) < FLEE_FAR && this.seesT(e, t)) { seen = true; if (this.distTo(e, t) < CORNER_R) { pressed = true; e.target = t.id; } }
          e.lost = seen ? 0 : e.lost + dt;
          e.flip = pressed ? e.flip + dt : 0;   // (the dodge's timer, free while she runs)
          if (e.flip >= CORNER_TIME) { this.startChase(e); break; }
          if (e.lost >= FLEE_REST) { e.path = []; this.set(e, 'rest'); this.ev('twistedRest', e); break; }
          if (!e.path.length && seen && e.t > 0.3) {
            // the end of the run and still in sight: another way out, or (cornered) she turns and fights
            this.fleePath(e);
            if (!e.path.length) { this.startChase(e); break; }
          }
          this.moveAlong(e, dt, SP_FLEE);
          break;
        }
        case 'rest':
          for (const t of g.targets()) if (this.same(e, t) && this.distTo(e, t) < (t.sneaking ? WAKE_SNEAK : WAKE_R) && g.nav.los(e, t)) { this.wake(e); e.target = t.id; break; }
          if (e.state !== 'rest') break;
          e.hp = Math.min(maxHp(e.kind), e.hp + REGEN * dt);
          if (e.hp >= maxHp(e.kind)) { this.set(e, 'waking'); this.ev('twistedRise', e); }
          break;
      }
    }
  }

  /** The blade can get at the target: in sight, on his own floor (not up a flight of stairs) and with nothing low between them (a desk, a window sill, a downed barricade), as for the lunge. */
  private reach(e: Twisted) { const p = this.tgt(e); return !!p && this.sees(e) && Math.abs(p.y - e.y) < 0.6 && this.g.nav.walkLine(e, p); }
  private dmg(e: Twisted) { return e.kind === 'lamina' ? LAMINA_DMG : 1; }
  /** She turns tail (already running: she only finds her way again, the shot having stopped her short). */
  private flee(e: Twisted) {
    if (e.state !== 'flee') { this.set(e, 'flee'); e.lost = 0; e.flip = 0; this.ev('twistedFlee', e); }
    this.fleePath(e);
  }
  /** A way to the free spot of her floor farthest from the one she runs from: the nearest dreamer who sees her, or else the one she was after (no path left: nowhere worth running to). A way that starts by going past him is no way out. */
  private fleePath(e: Twisted) {
    const g = this.g, level = Math.round(e.y / H);
    let from: { x: number; z: number } = this.tgt(e) ?? e, bd = Infinity;
    for (const t of g.targets()) { const d = this.distTo(e, t); if (d < bd && this.seesT(e, t)) { bd = d; from = t; } }
    const here = Math.hypot(from.x - e.x, from.z - e.z), past = (path: P3[]) => path.slice(0, 8).some((n) => Math.hypot(n.x - from.x, n.z - from.z) < Math.min(here, 3) - 0.5);
    const spots = g.map.zones.filter((z) => z.level === level && z.free.length).map((z) => { const c = z.free[z.free.length >> 1]; return { x: (c % W) + 0.5, y: level * H, z: Math.floor(c / W) + 0.5 }; })
      .map((s) => ({ s, d: Math.hypot(s.x - from.x, s.z - from.z) })).filter((o) => o.d > here + 3).sort((a, b) => b.d - a.d);
    e.path = [];
    for (const o of spots.slice(0, 4)) { const path = g.nav.findPath(e, o.s, this.avoid(e)); if (path?.length && !past(path)) { e.path = path; return; } }
  }
  private slash(e: Twisted) { this.set(e, 'ceifar'); e.left = -1; e.path = []; this.ev('twistedSlash', e); }
  private startChase(e: Twisted) { e.lost = 0; e.repath = 0; e.path = []; this.set(e, 'chase'); }
  private goHome(e: Twisted) {
    e.path = this.g.nav.findPath(e, e.home, this.avoid(e)) ?? [];
    if (!e.path.length) { e.x = e.home.x; e.z = e.home.z; e.y = e.home.y; }
    this.set(e, 'home');
  }
  private face(e: Twisted, dt: number) {
    const p = this.tgt(e);
    if (!p) return;
    let da = Math.atan2(p.x - e.x, p.z - e.z) - e.yaw; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    e.yaw += da * Math.min(1, dt * 8);
  }
  /** Body fits at (x,z) on its own level (flat floor or stairs). */
  private fits(e: Twisted, x: number, z: number): boolean {
    const m = this.g.map;
    for (const [ox, oz] of [[0, 0], [BODY, BODY], [BODY, -BODY], [-BODY, BODY], [-BODY, -BODY]]) if (surface(m, x + ox, z + oz, e.y) === null) return false;
    return true;
  }
  /** Straight move of `dist` m along (dx,dz); when blocked, `slide` tries turning up to 90° either way. False when it could not move. */
  private step(e: Twisted, dx: number, dz: number, dist: number, slide: boolean): boolean {
    const angles = slide ? [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57] : [0];
    for (const a of angles) {
      const c = Math.cos(a), s = Math.sin(a), vx = dx * c - dz * s, vz = dx * s + dz * c;
      const nx = e.x + vx * dist, nz = e.z + vz * dist;
      if (!this.fits(e, nx, nz)) continue;
      e.x = nx; e.z = nz; e.y = surface(this.g.map, nx, nz, e.y) ?? e.y;
      this.footstep(e, dist);
      return true;
    }
    return false;
  }
  private footstep(e: Twisted, d: number) {
    e.stepAcc += d;
    if (e.stepAcc > 1.1) { e.stepAcc = 0; this.ev('tstep', e); }
  }
  /** Follows the path; true when it is finished. */
  private moveAlong(e: Twisted, dt: number, speed: number): boolean {
    let budget = speed * dt;
    while (e.path.length && budget > 0) {
      const tgt = e.path[0], dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { e.y = tgt.y; e.path.shift(); continue; }
      const st = Math.min(budget, d), k = st / d;
      e.x += dx * k; e.z += dz * k; e.y += (tgt.y - e.y) * k; budget -= st;
      let da = Math.atan2(dx, dz) - e.yaw; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      e.yaw += da * Math.min(1, dt * 10);
      this.footstep(e, st);
    }
    return e.path.length === 0;
  }
}
