import { SON_KINDS, sonDe, type SonKind } from '../sim/sonhadores';
import { MAX_PESADELOS, MAX_SONHADORES, type Side } from '../sim/side';
import { PES_KINDS, type PesKind } from '../sim/zelador';
import type { Dificuldade } from '../sim/dificuldade';

/**
 * The rules of a room, as pure functions over its state: who is in it, on which side, ready or not, the host's
 * settings and the countdown to the start. The host applies them; guests only receive the result.
 */
export type MapSize = 'dinamico' | 'pequeno' | 'medio' | 'grande';
export type Keys = 'dinamico' | number;
export interface Member { id: string; name: string; side: Side; ready: boolean; /** which nightmare, when on that side (absent: the Carniceiro) */ kind?: PesKind; /** which dreamer, when on that side (absent: by the seat: sonhadores.ts) */ son?: SonKind;
  /** played by the host's computer (bots.ts): always ready, taken out by the host */ bot?: boolean }
export interface Settings {
  size: MapSize; keys: Keys; friendlyFire: boolean;
  /** the school's enemies (A Mão, the Retorcidos) in the match */
  enemies: boolean;
  /** normal or Pesadelo (dificuldade.ts) */
  dificuldade: Dificuldade;
}
export interface RoomState { code: string; host: string; members: Member[]; settings: Settings; countdown: number | null }

export const COUNTDOWN = 3, MAX_KEYS = 12;

const count = (s: RoomState, side: Side) => s.members.filter((m) => m.side === side).length;
const unready = (s: RoomState): RoomState => ({ ...s, members: s.members.map((m) => ({ ...m, ready: !!m.bot })), countdown: null });

export function newRoom(code: string, host: string, hostName: string): RoomState {
  return { code, host, members: [{ id: host, name: hostName, side: 'sonhador', ready: false }], settings: { size: 'dinamico', keys: 'dinamico', friendlyFire: true, enemies: true, dificuldade: 'normal' }, countdown: null };
}
export function addMember(s: RoomState, id: string, name: string): RoomState | string {
  if (s.members.length >= MAX_PESADELOS + MAX_SONHADORES) return 'Sala cheia';
  const side: Side = count(s, 'sonhador') < MAX_SONHADORES ? 'sonhador' : 'pesadelo';
  return { ...s, members: [...s.members, { id, name, side, ready: false }], countdown: null };
}
/** The host adds a bot on a side: "BOT n", always ready. */
export function addBot(s: RoomState, by: string, side: Side): RoomState | string {
  if (by !== s.host) return 'Só quem criou a sala muda isso';
  if (s.members.length >= MAX_PESADELOS + MAX_SONHADORES) return 'Sala cheia';
  if (side === 'pesadelo' && count(s, 'pesadelo') >= MAX_PESADELOS) return 'Já há 2 pesadelos';
  if (side === 'sonhador' && count(s, 'sonhador') >= MAX_SONHADORES) return 'Já há 4 sonhadores';
  let n = 1; while (s.members.some((m) => m.id === 'bot:' + n)) n++;
  return { ...s, members: [...s.members, { id: 'bot:' + n, name: 'BOT ' + n, side, ready: true, bot: true }], countdown: null };
}
/** The host takes a bot out (a person is not taken out this way). */
export function removeBot(s: RoomState, by: string, id: string): RoomState | string {
  if (by !== s.host) return 'Só quem criou a sala muda isso';
  return s.members.some((m) => m.id === id && m.bot) ? removeMember(s, id) : s;
}
export const removeMember = (s: RoomState, id: string): RoomState => ({ ...s, members: s.members.filter((m) => m.id !== id), countdown: null });
export function toggleSide(s: RoomState, id: string): RoomState | string {
  const m = s.members.find((x) => x.id === id);
  if (!m) return s;
  const to: Side = m.side === 'sonhador' ? 'pesadelo' : 'sonhador';
  if (to === 'pesadelo' && count(s, 'pesadelo') >= MAX_PESADELOS) return 'Já há 2 pesadelos';
  if (to === 'sonhador' && count(s, 'sonhador') >= MAX_SONHADORES) return 'Já há 4 sonhadores';
  return unready({ ...s, members: s.members.map((x) => (x.id === id ? { ...x, side: to } : x)) });
}
/** A nightmare picks the next kind of nightmare; a dreamer, the next dreamer. */
export function toggleKind(s: RoomState, id: string): RoomState {
  const m = s.members.find((x) => x.id === id);
  if (!m) return s;
  if (m.side === 'sonhador') {
    const son = SON_KINDS[(SON_KINDS.indexOf(sonDe(s.members, id)) + 1) % SON_KINDS.length];
    return unready({ ...s, members: s.members.map((x) => (x.id === id ? { ...x, son } : x)) });
  }
  const kind = PES_KINDS[(PES_KINDS.indexOf(m.kind ?? 'carniceiro') + 1) % PES_KINDS.length];
  return unready({ ...s, members: s.members.map((x) => (x.id === id ? { ...x, kind } : x)) });
}
export function setReady(s: RoomState, id: string, on: boolean): RoomState {
  const next = { ...s, members: s.members.map((x) => (x.id === id ? { ...x, ready: on } : x)) };
  return on ? next : { ...next, countdown: null };
}
export function setSettings(s: RoomState, by: string, p: Partial<Settings>): RoomState | string {
  if (by !== s.host) return 'Só quem criou a sala muda isso';
  if (p.keys !== undefined && p.keys !== 'dinamico' && !(Number.isInteger(p.keys) && p.keys >= 1 && p.keys <= MAX_KEYS)) return 'Chaves: de 1 a 12';
  return unready({ ...s, settings: { ...s.settings, ...p } });
}
export function valid(s: RoomState): boolean {
  const p = count(s, 'pesadelo'), d = count(s, 'sonhador');
  return p >= 1 && p <= MAX_PESADELOS && d >= 1 && d <= MAX_SONHADORES;
}
/** Counts down while everyone is ready and the room is valid; `start` when it reaches 0. */
export function tick(s: RoomState, dt: number): { s: RoomState; start: boolean } {
  if (!valid(s) || !s.members.every((m) => m.ready)) return { s: s.countdown === null ? s : { ...s, countdown: null }, start: false };
  const left = (s.countdown ?? COUNTDOWN) - dt;
  if (left <= 1e-9) return { s: { ...s, countdown: 0 }, start: true };
  return { s: { ...s, countdown: left }, start: false };
}
export function resolveSize(st: Settings, sonhadores: number): Exclude<MapSize, 'dinamico'> {
  if (st.size !== 'dinamico') return st.size;
  return sonhadores <= 1 ? 'pequeno' : sonhadores >= 4 ? 'grande' : 'medio';
}
export const resolveKeys = (st: Settings, sonhadores: number): number => (st.keys === 'dinamico' ? sonhadores + 2 : st.keys);
