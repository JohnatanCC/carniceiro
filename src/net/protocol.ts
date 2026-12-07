import type { Side } from '../sim/side';
import type { Member, RoomState, Settings } from './room';

/** What the browsers of a room say to each other. Guests speak to the host (C→H); the host answers (H→C). */
export type { Side };
export const PROTOCOL_V = 3;
export const WRONG_VERSION = 'Versão diferente do jogo';

/** guest → host */
export type ToHost =
  | { t: 'hello'; v: number; name: string }
  | { t: 'side' }
  | { t: 'kind' }
  | { t: 'ready'; on: boolean }
  | { t: 'settings'; size?: Settings['size']; keys?: Settings['keys']; friendlyFire?: boolean; enemies?: boolean; dificuldade?: Settings['dificuldade'] }
  | { t: 'input'; seq: number; inputs: unknown[] }
  | { t: 'leave' };

/** host → guests */
export type ToGuest =
  | { t: 'room'; state: RoomState }
  | { t: 'start'; seed: number; settings: { size: Exclude<Settings['size'], 'dinamico'>; keys: number; friendlyFire: boolean; enemies?: boolean; dificuldade?: Settings['dificuldade'] }; members: Member[] }
  /** the match is over and its result shown: everyone back to the room */
  | { t: 'lobby'; state: RoomState }
  | { t: 'snap'; snap: unknown }
  | { t: 'erro'; msg: string };

/** The host's answer to a hello: null when the guest speaks this version of the game. */
export const checkHello = (m: { v: number }): string | null => (m.v === PROTOCOL_V ? null : WRONG_VERSION);
