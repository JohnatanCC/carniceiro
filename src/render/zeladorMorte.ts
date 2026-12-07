import type { ZAnim } from './zelador';

/**
 * The Zelador's kill, as a timeline (seconds since the death): he draws his free arm back and punches the dreamer in
 * the face, levels the great blade, drives it through their chest and lifts them on it; then wire comes in from every
 * edge of the screen, closing on the middle as it darkens, and it cuts to black. Pure numbers: the view, the camera,
 * the screen and the sounds all read from here.
 */
export const ZMORTE_SECS = 6.0;
/** the punch lands; the blade goes in; the lift, from and to; the wire starts; the cut to black (the same as the Carniceiro's: screenFx.ts) */
export const ZM_SOCO = 0.45, ZM_FINCA = 1.7, ZM_ERGUE_DE = 2.05, ZM_ERGUE_ATE = 3.2, ZM_ARAMES = 3.5, ZM_CORTE = 5.4;
/** how far in front of the dreamer he stands (m), and how high the blade lifts them (m) */
export const ZM_DIST = 1.45, ZM_ALTO = 0.7;
/** how far below the dreamer's eyes the fist lands and the blade goes in (m) */
export const ZM_ROSTO = 0.06, ZM_PEITO = 0.4;

const ease = (k: number) => { const c = Number.isFinite(k) ? Math.max(0, Math.min(1, k)) : 0; return c * c * (3 - 2 * c); };
/** His animation `t` seconds in. */
export function zmAnim(t: number): ZAnim {
  if (!(t >= 0.2)) return 'mataRecua';
  if (t < 0.95) return 'mataSoco';
  if (t < ZM_FINCA - 0.12) return 'mataArma';
  if (t < ZM_ERGUE_DE) return 'mataFinca';
  return 'mataErgue';
}
/** 0 on their feet … 1 held up on the blade */
export const zmErgue = (t: number): number => ease((t - ZM_ERGUE_DE) / (ZM_ERGUE_ATE - ZM_ERGUE_DE));
/** 0 no wire … 1 the wire has closed on the middle of the screen */
export const zmArames = (t: number): number => ease((t - ZM_ARAMES) / (ZM_CORTE - ZM_ARAMES));
/** where the dreamer looks: 0 at his face … 1 at the hand on the blade (down, at what is in their chest) */
export const zmOlhar = (t: number): number => ease((t - (ZM_FINCA - 0.3)) / 0.4) * (0.9 - 0.4 * zmErgue(t));
/** how dark the screen is under the wire, 0..1 (the cut to black itself is the screen's) */
export const zmEscuro = (t: number): number => { const k = zmArames(t); return k * k * 0.8; };

export type ZmEvento = 'soco' | 'finca' | 'ergue' | 'arame';
const EVENTOS: { t: number; e: ZmEvento }[] = [
  { t: ZM_SOCO, e: 'soco' }, { t: ZM_FINCA, e: 'finca' }, { t: ZM_ERGUE_DE, e: 'ergue' },
  ...[0, 0.3, 0.6, 0.85, 1.1, 1.3, 1.5, 1.65].map((d) => ({ t: ZM_ARAMES + d, e: 'arame' as const })),
];
/** what happens in (t0, t1]: for the sounds, the knocks on the camera and the red flashes */
export function zmEventos(t0: number, t1: number): ZmEvento[] { return EVENTOS.filter((x) => x.t > t0 && x.t <= t1).map((x) => x.e); }
