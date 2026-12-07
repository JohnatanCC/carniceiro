import type { GameMap } from './map';
import type { Nav } from './nav';
import type { GameEvent } from './game';

/** Someone the school's enemies go after: a dreamer (or the one player). */
export interface Target {
  id: string; x: number; y: number; z: number; yaw: number;
  moving: boolean; running: boolean; sneaking: boolean; vault: unknown;
  /** seconds left held by A Mão */
  held: number;
  /** flashlight on */
  light: boolean;
  gun: { reloading: number; loaded: number };
}
/**
 * What the school's enemies (A Mão, the Retorcidos) need from a game: the map, the paths, the sounds, noise, and who
 * they can hurt. The one-player game is an arena with one target; a match is one with every dreamer that can be hurt.
 */
export interface Arena {
  map: GameMap; nav: Nav;
  targets(): Target[];
  emit(type: string, e?: Omit<GameEvent, 'type'>): void;
  noise(x: number, z: number, y: number, radius: number, kind: string): void;
  /** A Mão grabbed this one: no walking for `secs`. */
  hold(id: string, secs: number): void;
  damage(id: string, n: number, from?: { x: number; z: number }): void;
  playing(): boolean;
  /** called on every shot with that shot's damage function (0 = missed), so the enemies can take hits */
  onShot: ((hit: (x: number, z: number, y: number) => number) => void) | null;
}
