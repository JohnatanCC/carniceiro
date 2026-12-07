import type { SnapPlayer, WorldState } from '../sim/match';
import type { PesKind } from '../sim/zelador';
import { pesHidden } from '../terror';
import { MORTE_ALCANCE } from './carniceiro/morte';
import type { MState } from '../sim/monster';
import { SCRATCH_LIFE, AIM_CONE } from '../sim/mrules';
import { H } from '../sim/map';

/**
 * What the match draws, decided apart from three: who a fallen dreamer watches, which auras each side sees, the
 * Carniceiro's pose for a nightmare's attack, and how bright a scratch mark still is.
 */

/** The living dreamer a spectator watches: the others alive, in order; `pick` (a click count) goes round them. */
export function spectateTarget(players: SnapPlayer[], myId: string, pick: number): string | null {
  const alive = players.filter((p) => p.id !== myId && p.son?.life === 'vivo');
  if (!alive.length) return null;
  const n = alive.length;
  return alive[((pick % n) + n) % n].id;
}

export interface Aura { kind: 'corpse' | 'keys' | 'dreamer'; x: number; y: number; z: number }
/**
 * Seen through the walls: a dreamer sees the teammates' bodies and the keys on the floor; a nightmare sees the dreamers
 * marked with an aura (where they stand, or where their body lies).
 */
export function aurasFor(view: { players: SnapPlayer[]; world: WorldState | null; meState: SnapPlayer | null }, mySide: 'sonhador' | 'pesadelo'): Aura[] {
  if (!view.world) return [];
  const out: Aura[] = [], myId = view.meState?.id;
  if (mySide === 'sonhador') {
    for (const p of view.players) if (p.id !== myId && p.son?.life === 'morto' && p.son.corpse) out.push({ kind: 'corpse', ...p.son.corpse });
    for (const d of view.world.dropped) out.push({ kind: 'keys', x: d.x, y: d.y, z: d.z });
    return out;
  }
  for (const p of view.players) {
    const s = p.son;
    if (!s?.aura) continue;
    if (s.life === 'vivo') out.push({ kind: 'dreamer', x: p.x, y: p.y, z: p.z });
    else if (s.life === 'morto' && s.corpse) out.push({ kind: 'dreamer', ...s.corpse });
  }
  return out;
}

/** The Carniceiro's pose for a nightmare: gone in a locker or killing first, then stunned and breaking, then the attack, then walking or running. */
export function pesAnim(pes: SnapPlayer['pes'] | undefined, moving: boolean, running: boolean): MState {
  switch (pes?.power?.mode) {
    case 'teleporte': case 'armario': case 'saindo': return 'inLocker';
    case 'matando': return 'dropping';
    case 'abrindo': return 'search';
  }
  if (pes?.stun) return 'stunned';
  if (pes?.breaking) return 'breaking';
  switch (pes?.attack) {
    case 'segurando': return 'windup';
    case 'investida': return 'chase';
    case 'golpe': return 'dropping';
    case 'pausa': return 'recover';
  }
  return !moving ? 'wait' : running ? 'chase' : 'patrol';
}

/** A scratch mark's brightness `t` seconds after it was left: 1, fading to 0 over its life. */
export const scratchAlpha = (t: number): number => Math.max(0, Math.min(1, 1 - t / SCRATCH_LIFE));

type LockerAt = { id: number; level: number; cx: number; cz: number };
type V3 = { x: number; y: number; z: number };
/** The locker nearest the centre of the view (`dir` a unit vector), at most AIM_CONE off it, any floor, any distance; -1 none. */
export function aimLocker(eye: V3, dir: V3, lockers: LockerAt[]): number {
  let best = -1, ba = AIM_CONE;
  for (const l of lockers) {
    const vx = l.cx + 0.5 - eye.x, vy = l.level * H + 1 - eye.y, vz = l.cz + 0.5 - eye.z, d = Math.hypot(vx, vy, vz);
    if (d < 0.3) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, (vx * dir.x + vy * dir.y + vz * dir.z) / d)));
    if (a <= ba) { ba = a; best = l.id; }
  }
  return best;
}
export interface LockerMark { id: number; x: number; y: number; z: number; kind: 'livre' | 'trancado' | 'exposto'; aimed: boolean }
/** The nightmare's locker view: every locker (on the floor of its cell), locked, holding an exposed dreamer, or free. */
export function lockerMarks(lockers: LockerAt[], players: SnapPlayer[], world: WorldState | null, aim: number): LockerMark[] {
  const exposed = new Set(players.filter((p) => p.son?.hide?.exposed).map((p) => p.son!.hide!.locker));
  return lockers.map((l) => ({
    id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5, aimed: l.id === aim,
    kind: world?.lockers[l.id] === '1' ? 'trancado' : exposed.has(l.id) ? 'exposto' : 'livre',
  }));
}

/**
 * The kill on the nightmare's own screen: while the dreamer sees his scene (carniceiro/morte.ts, zeladorMorte.ts), he
 * sees them drop to their knees and fall, his view drawn down onto them, and strikes them again as they go: a blow at
 * each of ABATE_GOLPES (s), each ABATE_GOLPE long.
 */
export const ABATE_SECS = 2.4, ABATE_GOLPES = [0.12, 0.6, 1.05, 1.45], ABATE_GOLPE = 0.16;
/** whether, `t` seconds into his kill, a blow is in the air */
export const abateGolpeando = (t: number): boolean => ABATE_GOLPES.some((g) => t >= g && t < g + ABATE_GOLPE);
/** how many blows began after `t0` and by `t1` (each landing once, however the frames fall) */
export const golpesAbate = (t0: number, t1: number): number => ABATE_GOLPES.filter((g) => t0 < g && t1 >= g).length;
/** where his view goes in his kill: yaw and pitch from `eye` to the body at `at` (pitch down to the chest) */
export function olharAbate(eye: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }): { yaw: number; pitch: number } {
  const dx = at.x - eye.x, dz = at.z - eye.z, h = Math.max(0.3, Math.hypot(dx, dz));
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(at.y + 0.5 - eye.y, h) };
}

/**
 * Who killed a dreamer, for the kill scene on their screen (carniceiro/morte.ts, zeladorMorte.ts): the nearest
 * nightmare within MORTE_ALCANCE of where they fell, on that floor and out of its power. Null (a plain fall) for the
 * Zelador's wire from afar, a Retorcido, or a locker capture (that one has its own scene).
 */
export function quemMatou(at: { x: number; y: number; z: number }, players: SnapPlayer[]): { id: string; kind: PesKind } | null {
  let best: { id: string; kind: PesKind } | null = null, bd = MORTE_ALCANCE;
  for (const p of players) {
    if (!p.pes || pesHidden(p.pes) || Math.abs(p.y - at.y) > 1.5) continue;
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (d <= bd) { bd = d; best = { id: p.id, kind: p.pes.kind ?? 'carniceiro' }; }
  }
  return best;
}
