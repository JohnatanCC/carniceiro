import { type GameMap, type Container, type Pallet, idx, levelOf, B_NONE, B_PALLET } from './map';
import type { Nav } from './nav';
import type { Rng } from './rng';

/**
 * Rules shared by the single-player game and the multiplayer match, as pure functions: they change the state they
 * are given and say what happened; whoever calls them emits the events and makes the noise.
 */

/** Double-barrelled shotgun: shells in the barrels, spare shells, seconds left of a reload, seconds before it can fire again. */
export interface Gun { loaded: number; reserve: number; reloading: number; cooldown: number }
export const BARRELS = 2, START_SHELLS = 12, RELOAD_TIME = 1, FIRE_GAP = 0.25, SHOT_NOISE = 35;
/** cone half-angle (rad) and range (m) of a shot; damage up close and at the far end */
export const SHOT_CONE = 0.12, SHOT_RANGE = 15, SHOT_NEAR = 4, DMG_NEAR = 24, DMG_FAR = 8;
export interface Skill { phase: 'warn' | 'run'; t: number; angle: number; zone: number; len: number }
export interface Inventory { keys: number; locks: number; medkit: number; gun: Gun }
export const MEDKIT_CHARGES = 4;

export const newGun = (): Gun => ({ loaded: BARRELS, reserve: START_SHELLS - BARRELS, reloading: 0, cooldown: 0 });

/** Take the medkit left in a searched container; false (and it stays) when the one carried is still full. */
export function takeMedkit(c: Container, inv: Inventory): boolean {
  if (inv.medkit >= MEDKIT_CHARGES) return false;
  c.loot = null; inv.medkit = MEDKIT_CHARGES;
  return true;
}
/** Finish searching a container: it is searched, it gives a shell, and its loot goes to `inv`. */
export function searchContainer(c: Container, inv: Inventory): 'key' | 'lock' | 'medkit' | 'empty' | 'full-medkit' {
  c.searched = true;
  inv.gun.reserve++;
  if (c.loot === 'key') { c.loot = null; inv.keys++; return 'key'; }
  if (c.loot === 'lock') { c.loot = null; inv.locks++; return 'lock'; }
  if (c.loot === 'medkit') return takeMedkit(c, inv) ? 'medkit' : 'full-medkit';
  return 'empty';
}

export function dropPallet(m: GameMap, pl: Pallet): void {
  pl.state = 'down';
  for (const [cx, cz] of pl.cells) m.block[pl.level][idx(cx, cz)] = B_PALLET;
}
export function breakPallet(m: GameMap, pl: Pallet): void {
  pl.state = 'broken';
  for (const [cx, cz] of pl.cells) if (m.block[pl.level][idx(cx, cz)] === B_PALLET) m.block[pl.level][idx(cx, cz)] = B_NONE;
}
/** A body of radius `r` overlapping the fallen barricade is pushed to the nearer side. */
export function pushOffPallet(pl: Pallet, b: { x: number; z: number }, r: number): void {
  const [c0x, c0z] = pl.cells[0];
  const xs = pl.cells.map(([cx]) => cx), zs = pl.cells.map(([, cz]) => cz);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, z0 = Math.min(...zs), z1 = Math.max(...zs) + 1;
  if (!(b.x > x0 - r && b.x < x1 + r && b.z > z0 - r && b.z < z1 + r)) return;
  if (pl.alongX) b.z = b.z < c0z + 0.5 ? c0z - r - 0.02 : c0z + 1 + r + 0.02;
  else b.x = b.x < c0x + 0.5 ? c0x - r - 0.02 : c0x + 1 + r + 0.02;
}
/** Close enough to a barricade to be under it when it falls. */
export function underPallet(pl: Pallet, b: { x: number; y: number; z: number }): boolean {
  return levelOf(b.y) === pl.level && pl.cells.some(([cx, cz]) => Math.hypot(cx + 0.5 - b.x, cz + 0.5 - b.z) < 1.2);
}
/** Where a vault over the fallen barricade lands, from the side `b` stands on. */
export function palletVaultTarget(pl: Pallet, b: { x: number; z: number }): { x: number; z: number } {
  const [c0x, c0z] = pl.cells[0];
  if (pl.alongX) return { x: b.x, z: b.z < c0z + 0.5 ? c0z + 1.5 : c0z - 0.5 };
  return { x: b.x < c0x + 0.5 ? c0x + 1.5 : c0x - 0.5, z: b.z };
}

export const newSkill = (R: Rng): Skill => ({ phase: 'warn', t: 0, angle: 0, zone: R.range(0.35, 0.82), len: 0.13 });
/** One step of a skill check: a warning, then the needle turns once; a press in the zone is good, any other press or none is a fail. */
export function stepSkill(s: Skill, dt: number, pressed: boolean): 'good' | 'fail' | null {
  s.t += dt;
  if (s.phase === 'warn') { if (s.t >= 0.6) { s.phase = 'run'; s.t = 0; } return null; }
  s.angle = s.t / 1.1;
  if (pressed) return s.angle >= s.zone && s.angle <= s.zone + s.len ? 'good' : 'fail';
  return s.angle >= 1 ? 'fail' : null;
}

export function startReload(gun: Gun): boolean {
  if (gun.loaded >= BARRELS || gun.reserve <= 0 || gun.reloading > 0) return false;
  gun.reloading = RELOAD_TIME;
  return true;
}
/**
 * Time passing for the gun: cooldown, a reload going on, or R pressed. 'busy' means it cannot fire this step
 * (reloading, or R was pressed); null means it is free to fire.
 */
export function stepGun(gun: Gun, dt: number, reloadPressed: boolean): 'reloadStart' | 'reloaded' | 'busy' | null {
  gun.cooldown = Math.max(0, gun.cooldown - dt);
  if (gun.reloading > 0) {
    gun.reloading -= dt;
    if (gun.reloading > 0) return 'busy';
    gun.reloading = 0;
    const n = Math.min(BARRELS - gun.loaded, gun.reserve); gun.loaded += n; gun.reserve -= n;
    return 'reloaded';
  }
  if (reloadPressed) return startReload(gun) ? 'reloadStart' : 'busy';
  return null;
}
/** Pull the trigger: a shot, a reload when the barrels are empty, a dry click with nothing left, or nothing while cooling down. */
export function fireGun(gun: Gun): 'shot' | 'reload' | 'dry' | null {
  if (gun.cooldown > 0 || gun.reloading > 0) return null;
  if (gun.loaded <= 0) { if (gun.reserve > 0) { startReload(gun); return 'reload'; } return 'dry'; }
  gun.loaded--; gun.cooldown = FIRE_GAP;
  return 'shot';
}
/** Damage a shot fired now from `from` (looking along its yaw) does to a target at (x,z,y): 0 outside the cone, out of range or behind a wall. */
export function shotDamageAt(nav: Nav, from: { x: number; y: number; z: number; yaw: number }, x: number, z: number, y: number): number {
  const p = from, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d > SHOT_RANGE || Math.abs(y - p.y) > 1.3) return 0;
  if (d > 1e-3) { const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), cos = (dx * fx + dz * fz) / d; if (cos < (d > 0.6 ? Math.cos(SHOT_CONE + Math.atan2(0.35, d)) : 0.2)) return 0; }
  if (!nav.los({ x: p.x, y: p.y, z: p.z }, { x, y, z })) return 0;
  return d <= SHOT_NEAR ? DMG_NEAR : DMG_NEAR + ((DMG_FAR - DMG_NEAR) * (d - SHOT_NEAR)) / (SHOT_RANGE - SHOT_NEAR);
}
