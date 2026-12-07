import type { SnapPlayer, WorldState } from '../sim/match';
import type { MState } from '../sim/monster';
import { SCRATCH_LIFE } from '../sim/mrules';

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

/** The Carniceiro's pose for a nightmare: stunned and breaking first, then the attack, then walking or running. */
export function pesAnim(pes: SnapPlayer['pes'] | undefined, moving: boolean, running: boolean): MState {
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
