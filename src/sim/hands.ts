import { GameMap, H, W, idx, levelOf, surface, isOpen, B_NONE } from './map';
import type { Rng } from './rng';
import type { Arena, Target } from './arena';

/** A Mão: hands in walls and floors that grab a passing player and give away where he is. */
export const HAND_COUNT = 6, MAX_SPOTS = 20, SPOT_GAP = 4, SAFE_R = 8;
export const GRAB_R = 0.8, EMERGE_R = 4, SCRATCH_R = 6, LIGHT_R = 6, LIGHT_TIME = 1.5, LIGHT_COS = 0.9;
export const GONE_TIME = 25, REGROW_TIME = 5, RETRACT_TIME = 0.6, HOLD = 1, HOLD_RUN = 1.4, NOISE_R = 30;
/** distance from the wall face of a wall hand (m) */
export const WALL_OFF = 0.35;
/** height of a wall hand above its floor */
export const WALL_Y = 1.0;

export interface Spot { level: number; x: number; z: number; mount: 'wall' | 'floor'; nx: number; nz: number }
export type HandState = 'hidden' | 'emerging' | 'grab' | 'retract' | 'gone';
export interface Hand {
  id: number; spot: Spot; state: HandState; t: number; lit: number; scratch: number; goneFor: number; moveAfter: boolean;
  /** whom it holds while grabbing */
  who: string | null;
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Candidate points: doorways, beside windows and barricades (floor hands), and corridor walls. */
export function handSpots(map: GameMap, R: Rng): Spot[] {
  const free = (level: number, cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < W && cz < W && !map.ramp[idx(cx, cz)]
    && map.block[level][idx(cx, cz)] === B_NONE && surface(map, cx + 0.5, cz + 0.5, level * H) !== null;
  const floorAt = (level: number, cx: number, cz: number): Spot | null => {
    if (!free(level, cx, cz)) return null;
    const d = DIRS.find(([dx, dz]) => free(level, cx + dx, cz + dz));
    return d ? { level, x: cx + 0.5, z: cz + 0.5, mount: 'floor', nx: d[0], nz: d[1] } : null;
  };
  const doors: Spot[] = [], beside: Spot[] = [], walls: Spot[] = [];
  const push = (arr: Spot[], s: Spot | null) => { if (s) arr.push(s); };
  for (const d of map.doorways) push(doors, floorAt(d.level, d.cx, d.cz));
  for (const w of map.windows) for (const k of [-2, 2]) push(beside, floorAt(w.level, w.cx + (w.passX ? k : 0), w.cz + (w.passX ? 0 : k)));
  for (const pl of map.pallets) {
    const [mx, mz] = pl.cells[Math.floor(pl.cells.length / 2)];
    for (const k of [-2, 2]) push(beside, floorAt(pl.level, mx + (pl.alongX ? 0 : k), mz + (pl.alongX ? k : 0)));
  }
  for (const z of map.zones) if (z.kind === 'corridor') for (const i of z.free) {
    const cx = i % W, cz = Math.floor(i / W);
    if (!free(z.level, cx, cz)) continue;
    const solid = DIRS.filter(([dx, dz]) => !isOpen(map, z.level, cx + dx, cz + dz));
    if (solid.length !== 1) continue;
    const [dx, dz] = solid[0];
    if (!free(z.level, cx - dx, cz - dz)) continue;
    walls.push({ level: z.level, x: cx + 0.5 + dx * (0.5 - WALL_OFF), z: cz + 0.5 + dz * (0.5 - WALL_OFF), mount: 'wall', nx: -dx, nz: -dz });
  }
  const pools = [R.shuffle(doors), R.shuffle(walls), R.shuffle(beside)];
  const out: Spot[] = [];
  const far = (s: Spot, x: number, z: number) => s.level !== 0 || Math.hypot(s.x - x, s.z - z) >= SAFE_R;
  // never where a vault lands (one cell beside a window or barricade)
  const lands: [number, number, number][] = [];
  for (const w of map.windows) for (const k of [-1, 1]) lands.push([w.level, w.cx + 0.5 + (w.passX ? k : 0), w.cz + 0.5 + (w.passX ? 0 : k)]);
  for (const pl of map.pallets) for (const [cx, cz] of pl.cells) for (const k of [-1, 1]) lands.push([pl.level, cx + 0.5 + (pl.alongX ? 0 : k), cz + 0.5 + (pl.alongX ? k : 0)]);
  const clearOfLandings = (s: Spot) => lands.every(([l, x, z]) => l !== s.level || Math.hypot(s.x - x, s.z - z) > GRAB_R + 0.3);
  const ok = (s: Spot) => clearOfLandings(s) && far(s, map.spawn.x, map.spawn.z) && far(s, map.exit.x, map.exit.z)
    && out.every((o) => o.level !== s.level || Math.hypot(o.x - s.x, o.z - s.z) >= SPOT_GAP);
  for (let k = 0; out.length < MAX_SPOTS && pools.some((p) => p.length); k++) {
    const pool = pools[k % pools.length];
    while (pool.length) { const s = pool.shift()!; if (ok(s)) { out.push(s); break; } }
  }
  return out;
}

export class Hands {
  spots: Spot[]; list: Hand[] = [];
  private moveT: number;

  constructor(private g: Arena, private R: Rng) {
    this.spots = handSpots(g.map, R);
    const byLevel = [0, 1].map((l) => R.shuffle(this.spots.filter((s) => s.level === l)));
    const picked: Spot[] = [];
    for (let k = 0; picked.length < Math.min(HAND_COUNT, this.spots.length); k++) { const pool = byLevel[k % 2].length ? byLevel[k % 2] : byLevel[(k + 1) % 2]; picked.push(pool.shift()!); }
    this.list = picked.map((spot, id) => ({ id, spot, state: 'hidden', t: 0, lit: 0, scratch: R.range(0, 2), goneFor: 0, moveAfter: false, who: null }));
    this.moveT = R.range(60, 90);
  }

  /** Horizontal distance from a target to a spot, or Infinity on another floor. */
  private distTo(s: Spot, p: Target): number {
    if (levelOf(p.y) !== s.level || Math.abs(p.y - s.level * H) > 1.3) return Infinity;
    return Math.hypot(s.x - p.x, s.z - p.z);
  }
  /** The nearest target to a spot (null: nobody on its floor) and how far. */
  private nearest(s: Spot): { p: Target | null; d: number } {
    let p: Target | null = null, d = Infinity;
    for (const t of this.g.targets()) { const k = this.distTo(s, t); if (k < d) { d = k; p = t; } }
    return { p, d };
  }
  private dist(s: Spot): number { return this.nearest(s).d; }
  /** Moves h to a free point at least 12 m from the player (or on the other floor). */
  private relocate(h: Hand): boolean {
    const used = new Set(this.list.map((o) => o.spot));
    const free = this.spots.filter((s) => !used.has(s));
    if (!free.length) return false;
    const options = free.filter((s) => this.dist(s) > 12);
    h.spot = options.length ? this.R.pick(options) : free.reduce((a, b) => (this.dist(b) > this.dist(a) ? b : a)); h.lit = 0;
    return true;
  }

  update(dt: number) {
    const g = this.g, all = g.targets();
    if ((this.moveT -= dt) <= 0) {
      this.moveT = this.R.range(60, 90);
      const idle = this.list.filter((h) => h.state === 'hidden' && this.dist(h.spot) > 10);
      if (idle.length) this.relocate(this.R.pick(idle));
    }
    for (const h of this.list) {
      h.t += dt;
      const s = h.spot, pos = { x: s.x, y: s.level * H + (s.mount === 'wall' ? WALL_Y : 0), z: s.z, id: h.id };
      if (h.state === 'gone') { if (h.t >= h.goneFor) { h.state = 'hidden'; h.t = 0; } continue; }
      if (h.state === 'grab') { const w = all.find((t) => t.id === h.who); if (!w || w.held <= 0) { h.state = 'retract'; h.t = 0; h.who = null; } continue; }
      if (h.state === 'retract') {
        if (h.t >= RETRACT_TIME) { h.state = 'gone'; h.t = 0; if (h.moveAfter) { h.moveAfter = false; this.relocate(h); } }
        continue;
      }
      const { p, d } = this.nearest(s);
      if (d < SCRATCH_R && (h.scratch -= dt) <= 0) { h.scratch = this.R.range(2.2, 3.4); g.emit('handScratch', pos); }
      if (h.state === 'hidden' && d < EMERGE_R) { h.state = 'emerging'; h.t = 0; g.emit('handEmerge', pos); }
      else if (h.state === 'emerging' && d > EMERGE_R + 1) { h.state = 'hidden'; h.t = 0; }
      // a flashlight on it, from close by, with nothing in between
      const aimed = h.state === 'emerging' && all.some((t) => {
        const k = this.distTo(s, t), fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw);
        return t.light && k < LIGHT_R && k > 1e-3 && ((s.x - t.x) * fx + (s.z - t.z) * fz) / k >= LIGHT_COS && g.nav.los({ x: t.x, y: t.y, z: t.z }, { x: s.x, y: s.level * H, z: s.z });
      });
      h.lit = aimed ? h.lit + dt : Math.max(0, h.lit - dt * 2);
      if (h.lit >= LIGHT_TIME) { h.state = 'retract'; h.t = 0; h.lit = 0; h.goneFor = GONE_TIME; g.emit('handRetract', pos); continue; }
      if (p && d < GRAB_R && p.moving && !p.sneaking && !p.vault && p.held <= 0 && g.playing()) {
        g.hold(p.id, p.running ? HOLD_RUN : HOLD);
        h.state = 'grab'; h.t = 0; h.goneFor = REGROW_TIME; h.moveAfter = true; h.who = p.id;
        g.emit('handGrab', { ...pos, kind: p.id }); g.noise(p.x, p.z, p.y, NOISE_R, 'hand');
      }
    }
  }
}
