import { idx, FLOOR, B_NONE, H, type GameMap, type Container, W } from '../../sim/map';
import type { Monster } from '../../sim/monster';
import type { Action } from '../../sim/game';

/** What the object views read from the game (the showcase passes a fake one). */
export type GameLike = {
  map: Pick<GameMap, 'lockers' | 'containers' | 'pallets' | 'cells' | 'block' | 'zones' | 'zoneOf' | 'props'>;
  monster: Pick<Monster, 'x' | 'y' | 'z' | 'state' | 'fog' | 'lockerId'>;
  player: { action: Action | null };
};

export const PALLET_FALL = 0.25;
/** Fallen barricade angle from vertical: a 2.3 m pallet resting its top on the end of a 2 m gap (top ≈ 1.13 m high). */
export const PALLET_REST = Math.asin(2 / 2.3);
const BOUNCE = 0.15;

/** Angle (from vertical) of a falling barricade `t` seconds after the drop: accelerates, hits, bounces once, rests. */
export function palletFallAngle(t: number): number {
  if (t <= 0) return 0;
  if (t < PALLET_FALL) { const k = t / PALLET_FALL; return PALLET_REST * k * k; }
  if (t < PALLET_FALL + BOUNCE) return PALLET_REST - 0.05 * Math.sin((Math.PI * (t - PALLET_FALL)) / BOUNCE);
  return PALLET_REST;
}

/** Locker door hinge: bursts open fast, then a damped spring swings it shut. */
export class DoorSpring {
  angle = 0; vel = 0;
  private opening = 0; private target = 0;
  kick(open: number) { this.target = open; this.opening = 0.1; this.vel = 0; }
  step(dt: number) {
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(left, 1 / 120); left -= h;
      if (this.opening > 0) {
        this.opening -= h;
        this.angle = Math.min(this.target, this.angle + (this.target / 0.1) * h);
        if (this.opening <= 0) this.angle = this.target;
        continue;
      }
      this.vel += (-40 * this.angle - 5 * this.vel) * h;
      this.angle += this.vel * h;
      if (this.angle < 0) { this.angle = 0; this.vel = -this.vel * 0.4; }
      if (this.angle > 2) { this.angle = 2; this.vel = 0; }
    }
  }
}

/** How open a search container should be (0 shut, 1 fully out). */
export function drawerTarget(c: Container, action: Action | null): number {
  if (action && action.kind === 'search' && action.target === c.id) return 0.15 + 0.85 * action.progress;
  return c.searched ? 0.35 : 0;
}
/** Moves `v` toward `to` at a rate that covers 0..1 in `time` seconds. */
export function approach(v: number, to: number, dt: number, time = 0.3): number {
  const step = dt / time;
  return v < to ? Math.min(to, v + step) : Math.max(to, v - step);
}

/** The downed barricade the Carniceiro is smashing (nearest within 2.5 m while `breaking`), or -1. */
export function breakingPallet(g: GameLike): number {
  const m = g.monster;
  if (m.state !== 'breaking') return -1;
  let best = -1, bd = 2.5;
  for (const p of g.map.pallets) {
    if (p.state !== 'down' || Math.abs(p.level * H - m.y) > 1.3) continue;
    const n = p.cells.length, cx = (p.cells[0][0] + p.cells[n - 1][0]) / 2 + 0.5, cz = (p.cells[0][1] + p.cells[n - 1][1]) / 2 + 0.5;
    const d = Math.hypot(cx - m.x, cz - m.z);
    if (d <= bd) { bd = d; best = p.id; }
  }
  return best;
}

const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
/** Which way a search container faces: a free neighbour cell (same zone preferred), +z, −z, +x, −x; [0,1] if boxed in. */
export function containerFront(map: GameLike['map'], c: Container): [number, number] {
  const ok = (dx: number, dz: number) => {
    const x = c.cx + dx, z = c.cz + dz;
    if (x < 0 || z < 0 || x >= W || z >= W) return false;
    const i = idx(x, z);
    return map.cells[c.level][i] === FLOOR && map.block[c.level][i] === B_NONE;
  };
  const zone = map.zoneOf[c.level][idx(c.cx, c.cz)];
  const same = DIRS.find(([dx, dz]) => ok(dx, dz) && zone >= 0 && map.zoneOf[c.level][idx(c.cx + dx, c.cz + dz)] === zone);
  return same ?? DIRS.find(([dx, dz]) => ok(dx, dz)) ?? [0, 1];
}
