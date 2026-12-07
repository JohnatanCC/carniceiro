import type { SonKind } from './sonhadores';
import type { Inventory, Skill } from './rules';
import type { PesKind, WireState } from './zelador';

/** The numbers of a multiplayer match (tune them playing) and the state each side carries. */

/** the nightmare's speed, as a multiple of a dreamer's run (~5.3 m/s), the same walking or chasing */
export const PES_SPEED = 1.15;
export const HIT_RANGE = 1.8, HIT_CONE = 0.6;
/** holding the left button longer than this turns the swing into a lunge */
export const HOLD_LUNGE = 0.18;
export const LUNGE_MUL = 1.5, LUNGE_MAX = 0.6, SWING_TIME = 0.25;
export const PAUSE_HIT = 2.7, PAUSE_MISS = 1.5;
/** seconds the nightmare spends breaking a fallen barricade (as the AI Carniceiro) */
export const PES_BREAK = 2.2;
export const PES_VAULT = 1.7, PALLET_STUN = 2, SHOT_STUN = 0.8, SHOT_STUN_RANGE = 8;
export const SON_HP = 4, CHANCES = 3, RESPAWN_TIME = 30, REVIVE_MUL = 4;
export const BOOST_TIME = 1.8, BOOST_MUL = 1.5, INVULN_TIME = 1.2;
export const KEY_DEPOSIT = 1.5, EXIT_WINDOW = 180, ALERT_TIME = 3;
export const HEAL_KIT = 4, HEAL_HAND = 8, HEAL_RANGE = 1.5;
export const SKILL_CHANCE_HEAL = 0.5, SKILL_CHANCE_SEARCH = 0.22;
export const WIN_KILLS = 3, ESCAPE_RANGE = 1, RESULT_TIME = 12;
export const SCRATCH_LIFE = 6, SCRATCH_GAP = 0.8;

/** the Carniceiro's power: the transition, the wait inside, the way out, the recharge and the quiet after it */
export const TELEPORT_TIME = 1.5, POWER_CD = 12, STEALTH_TIME = 6, LOCKER_EXIT = 0.5, LOCK_DELAY = 2.5, LOCKER_FOG = 5, OPEN_TIME = 1;
/** hiding: getting in or out, and how long until the hiding place shows in the nightmare's locker view */
export const HIDE_TIME = 0.6, EXPOSE_TIME = 10, LOCK_TIME = 1.5;
/** the capture in a locker: how long, and when each blow lands */
export const KILL_TIME = 2.4, KILL_HITS = [0.6, 1.2, 1.8];
/** how far off the centre of the view (rad) a locker can be to be aimed at */
export const AIM_CONE = 0.14;

export type Life = 'vivo' | 'morto' | 'fugiu' | 'fora' | 'saiu';
/** something a dreamer does holding a key: the target is a container id, a player id or a door index */
export interface MAction { kind: 'search' | 'heal' | 'deposit' | 'revive' | 'lock'; target: string | number; progress: number }
export interface SonState {
  /** who this dreamer is (sonhadores.ts) */
  quem: SonKind;
  /** Emy: seconds until her vaults and the glass are silent again */
  quiet: number;
  hp: number; chances: number; life: Life;
  /** seconds left to respawn while 'morto' */
  respawn: number;
  /** where the body lies while 'morto' (and after a final death) */
  corpse: { x: number; y: number; z: number } | null;
  inv: Inventory; boost: number; invuln: number;
  action: MAction | null;
  skill: (Skill & { id: number }) | null;
  /** seen by the nightmares through the walls (after the spikes) */
  aura: boolean;
  /** in a locker: getting in, inside (for `hidden` s) or getting out */
  hide: Hide | null;
  /** held by a nightmare in the capture, waiting for the last blow */
  caught: boolean;
  /** seconds left held by A Mão */
  held: number;
  /** seconds left slowed by the Zelador's wire */
  slow: number;
}
export interface Hide { mode: 'entrando' | 'dentro' | 'saindo'; locker: number; t: number; hidden: number }
export interface Power {
  mode: 'livre' | 'teleporte' | 'armario' | 'saindo' | 'abrindo' | 'matando';
  /** the locker it goes to, is in, opens or kills at (-1 none) */
  locker: number; t: number;
  /** seconds until it can teleport again from outside; seconds left without a terror radius */
  cooldown: number; stealth: number;
  /** the dreamer being killed in the capture */
  victim: string | null;
}
export interface PesState {
  /** which nightmare this is */
  kind: PesKind;
  /** the Zelador's blade and charges (only he has them) */
  wire?: WireState;
  attack: 'pronto' | 'segurando' | 'investida' | 'golpe' | 'pausa'; t: number; stun: number;
  /** how long this pause lasts (after a hit or a miss) */
  pause: number;
  /** the barricade being broken, and for how long */
  breaking: { id: number; t: number } | null;
  power: Power;
}
