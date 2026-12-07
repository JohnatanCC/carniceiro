import type { SnapPlayer } from './sim/match';

/**
 * The terror radius: one track (public/audio/terror.ogg) cut in four looped sections — far, near, very near and the
 * chase. `max` is the farthest distance (m) a section plays at; times are seconds into the track.
 */
export const TERROR_BANDS: { max?: number; chase?: boolean; from: number; to: number }[] = [
  { max: 32, from: 0, to: 29 }, { max: 16, from: 29, to: 59 }, { max: 8, from: 59, to: 88 }, { chase: true, from: 88, to: Infinity },
];
export type Band = 0 | 1 | 2 | 3;
/** The section a dreamer hears with the nearest nightmare at `dist`: the chase over all; nothing past 32 m or while it hides. */
export function terrorBand(dist: number, chase: boolean, hidden = false): Band | null {
  if (hidden) return null;
  if (chase) return 3;
  if (dist <= 8) return 2;
  if (dist <= 16) return 1;
  if (dist <= 32) return 0;
  return null;
}
export const CHASE_RANGE = 12;
/** A chase: the nightmare running (or lunging) at most 12 m away on this floor, and the dreamer can see it. */
export function isChase(pes: SnapPlayer, me: { x: number; y: number; z: number }, seen: boolean): boolean {
  if (!seen || Math.abs(pes.y - me.y) > 1.5) return false;
  if (!pes.running && pes.pes?.attack !== 'investida') return false;
  return Math.hypot(pes.x - me.x, pes.z - me.z) <= CHASE_RANGE;
}

/** A nightmare the dreamers cannot hear: in its power (teleporting, in a locker, getting out, killing) or in the quiet after it. */
export function pesHidden(pes: SnapPlayer['pes'] | undefined): boolean {
  const w = pes?.power;
  if (!w) return false;
  return w.mode === 'teleporte' || w.mode === 'armario' || w.mode === 'saindo' || w.mode === 'matando' || w.stealth > 0;
}

/**
 * What a nightmare hears of its own music, with the nearest dreamer it could find at `dist`: the near sections from
 * 16 m in (none farther: the far one would only tell it someone is out there), the chase over all.
 */
export function pesBand(dist: number, chase: boolean): Band | null {
  const b = terrorBand(dist, chase);
  return b === 0 ? null : b;
}
