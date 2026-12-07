import { type GameMap, type WindowV, surface, levelOf, idx, H, STEP, FLOOR, B_NONE } from './map';
import type { Input } from './game';

/**
 * A body walking the map: the player of the one-player game and every player of a match. Pure functions over
 * (map, body, input), so the host and a predicting guest move a body the same way.
 */
export interface Vault { fx: number; fz: number; tx: number; tz: number; t: number; dur: number; /** a running (loud) vault */ fast?: boolean }
export interface Body { x: number; y: number; z: number; yaw: number; vault: Vault | null; moving: boolean; running: boolean; sneaking: boolean }

export const RADIUS = 0.3;
export const SP_SNEAK = 1.4, SP_WALK = 2.9, SP_RUN = 4.6;
export const VAULT_TIME = 0.85, VAULT_FAST = 0.5;
/** the most a body slides sideways to get around a corner it grazes */
export const CORNER_SLIDE = 0.25;
/** how near a window must be to vault it */
export const WINDOW_RANGE = 1.6;

/**
 * The centre has ground at the body's height, and so does each corner of it, except that on a stair ramp a
 * corner may hang over the lower floor beside it (else hugging the side of a ramp traps it once it is higher
 * than one step above that floor).
 */
export function canStand(m: GameMap, b: Body, x: number, z: number): boolean {
  const y = b.y;
  if (surface(m, x, z, y) === null) return false;
  const onRamp = m.ramp[idx(Math.floor(x), Math.floor(z))] !== 0;
  const corner = (cx: number, cz: number) => surface(m, cx, cz, y) !== null || (onRamp && overhangs(m, cx, cz, y));
  return corner(x - RADIUS, z - RADIUS) && corner(x + RADIUS, z - RADIUS) && corner(x - RADIUS, z + RADIUS) && corner(x + RADIUS, z + RADIUS);
}

/**
 * The body fits at (x, z) both at its height now and at the height it will stand there: stepping off the side of a
 * stair ramp drops it to the floor beside, where the ramp's edge may be more than a step above it.
 */
function standsAt(m: GameMap, b: Body, x: number, z: number): boolean {
  if (!canStand(m, b, x, z)) return false;
  const y = surface(m, x, z, b.y);
  return y === null || y === b.y || canStand(m, { ...b, y }, x, z);
}

/**
 * One step of the body: it turns to the input's yaw, then goes on with a vault if it is in one, else walks with
 * collision and corner sliding. `speedMul` above 1 is a speed boost (it also makes the walk a run). Returns the
 * distance walked (0 while vaulting).
 */
export function stepBody(m: GameMap, b: Body, input: Input, dt: number, speedMul = 1): number {
  b.yaw = input.yaw;
  if (b.vault) {
    const v = b.vault; v.t += dt; const k = Math.min(1, v.t / v.dur);
    b.x = v.fx + (v.tx - v.fx) * k; b.z = v.fz + (v.tz - v.fz) * k;
    if (k >= 1) { b.vault = null; b.moving = false; b.running = false; }
    return 0;
  }
  const len = Math.hypot(input.mx, input.mz);
  b.moving = len > 0.1; b.sneaking = input.sneak; b.running = b.moving && !input.sneak && (input.run || speedMul > 1);
  if (!b.moving) return 0;
  const sp = (input.sneak ? SP_SNEAK : b.running ? SP_RUN : SP_WALK) * speedMul;
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
  const dx = ((fx * input.mz + rx * input.mx) / len) * sp * dt, dz = ((fz * input.mz + rz * input.mx) / len) * sp * dt;
  const ox = b.x, oz = b.z, speedDt = sp * dt;
  // somewhere it cannot stand already (stuck in a wall): any step to open ground gets it out
  const free = !canStand(m, b, b.x, b.z);
  const fits = (x: number, z: number) => (free ? surface(m, x, z, b.y) !== null : standsAt(m, b, x, z));
  if (fits(b.x + dx, b.z)) b.x += dx; else if (Math.abs(dx) > 1e-4) slideCorner(m, b, 'x', dx, speedDt);
  if (fits(b.x, b.z + dz)) b.z += dz; else if (Math.abs(dz) > 1e-4) slideCorner(m, b, 'z', dz, speedDt);
  const s = surface(m, b.x, b.z, b.y); if (s !== null) b.y = s;
  return Math.hypot(b.x - ox, b.z - oz);
}

/**
 * The move of d along `axis` hit something. If it is only a corner grazed by at most CORNER_SLIDE,
 * shift sideways (at most speedDt) toward the free side, then take the move if it now fits.
 */
function slideCorner(m: GameMap, b: Body, axis: 'x' | 'z', d: number, speedDt: number): boolean {
  const step = Math.min(CORNER_SLIDE, speedDt);
  const at = (along: number, side: number) => (axis === 'x' ? standsAt(m, b, b.x + along, b.z + side) : standsAt(m, b, b.x + side, b.z + along));
  for (const sign of [1, -1]) {
    if (!at(d, sign * CORNER_SLIDE) || !at(0, sign * step)) continue;
    if (axis === 'x') b.z += sign * step; else b.x += sign * step;
    if (at(d, 0)) { if (axis === 'x') b.x += d; else b.z += d; }
    return true;
  }
  return false;
}

/** The window the body faces within reach (the one-player focus rule), or null. */
export function windowAhead(m: GameMap, b: Body): WindowV | null {
  const lvl = levelOf(b.y);
  if (Math.abs(b.y - lvl * H) >= 0.3) return null;
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  let best: WindowV | null = null, bs = Infinity;
  for (const w of m.windows) {
    if (w.level !== lvl) continue;
    const dx = w.cx + 0.5 - b.x, dz = w.cz + 0.5 - b.z, d = Math.hypot(dx, dz);
    if (d > WINDOW_RANGE) continue;
    const dot = d > 1e-3 ? (dx * fx + dz * fz) / d : 1;
    if (dot < 0.45 && d > 0.8) continue;
    const s = d - dot * 0.6;
    if (s < bs) { bs = s; best = w; }
  }
  return best;
}

/** Starts a vault to (tx, tz) if there is ground there; false if not. */
export function startVault(m: GameMap, b: Body, tx: number, tz: number, fast: boolean, dur?: number, mul = 1): boolean {
  if (surface(m, tx, tz, b.y) === null) return false;
  b.vault = { fx: b.x, fz: b.z, tx, tz, t: 0, dur: dur ?? (fast ? VAULT_FAST : VAULT_TIME) * mul, fast };
  return true;
}
/** Vaults the window to the side away from the body (in `dur` seconds when given). */
export function vaultWindow(m: GameMap, b: Body, w: WindowV, fast: boolean, dur?: number, mul = 1): boolean {
  if (w.passX) return startVault(m, b, b.x < w.cx + 0.5 ? w.cx + 1.5 : w.cx - 0.5, w.cz + 0.5, fast, dur, mul);
  return startVault(m, b, w.cx + 0.5, b.z < w.cz + 0.5 ? w.cz + 1.5 : w.cz - 0.5, fast, dur, mul);
}

/** (x,z) is clear flat floor lower than y by more than a step: a body standing higher may hang over it. */
function overhangs(m: GameMap, x: number, z: number, y: number): boolean {
  const i = idx(Math.floor(x), Math.floor(z));
  if (m.ramp[i]) return false;
  for (const l of [0, 1]) if (m.cells[l][i] === FLOOR && m.block[l][i] === B_NONE && l * H < y - STEP) return true;
  return false;
}
