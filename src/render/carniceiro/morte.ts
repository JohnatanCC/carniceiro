import type { MonsterLike } from './choreo';
import { MAOS_MORTE } from './ossos';

/**
 * The Carniceiro's kill, as a timeline (seconds since the death): he screams in the dreamer's face, the dreamer
 * falls on their back, six hands rise from the goo holding scissors and blades, and they stab again and again,
 * faster and faster, until all six come down together and the screen cuts to black. Pure numbers: the view, the
 * camera, the screen effects and the sounds all read from here.
 */
export const MORTE_SECS = 6.0, MORTE_PULAR = 0.9, MORTE_ALCANCE = 2.5, FIM_SIMPLES = 2.3;
export type FaseMorte = 'grito' | 'queda' | 'maos' | 'golpes' | 'fim';
export const FASES: { fase: FaseMorte; de: number; ate: number }[] = [
  { fase: 'grito', de: 0, ate: 0.9 }, { fase: 'queda', de: 0.9, ate: 1.6 }, { fase: 'maos', de: 1.6, ate: 2.4 },
  { fase: 'golpes', de: 2.4, ate: 5.4 }, { fase: 'fim', de: 5.4, ate: MORTE_SECS },
];
export const faseEm = (t: number): FaseMorte => FASES.find((f) => t < f.ate)?.fase ?? 'fim';

const MAOS_DE = 1.6, MAOS_ATE = 2.4, FINAL = 5.4;
/** the order the hands take turns in: never two neighbours in a row */
const ORDEM = [0, 3, 5, 1, 4, 2];
/** seconds a hand takes to come down, and to pull back up after the impact */
const DESCE = 0.16, VOLTA = 0.22;

/** the strikes: time of impact and which death hand (0..5); the gaps shrink; the last one is all six at once */
export const GOLPES: { t: number; mao: number }[] = (() => {
  const out: { t: number; mao: number }[] = [];
  for (let t = 2.55, gap = 0.34, i = 0; t < FINAL - 0.1; t += gap, gap = Math.max(0.12, gap * 0.9), i++) out.push({ t: Math.round(t * 1000) / 1000, mao: ORDEM[i % ORDEM.length] });
  for (let m = 0; m < MAOS_MORTE; m++) out.push({ t: FINAL, mao: m });
  return out;
})();

const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
/** per hand at time t: `subida` 0 hidden in the goo … 1 raised; `golpe` 0..1 (1 at the moment of impact) */
export function maoEm(mao: number, t: number): { subida: number; golpe: number } {
  if (!Number.isFinite(t) || !(mao >= 0 && mao < MAOS_MORTE)) return { subida: 0, golpe: 0 };
  const dur = (MAOS_ATE - MAOS_DE) / 2, from = MAOS_DE + (mao / (MAOS_MORTE - 1)) * dur;   // one after the other
  let golpe = 0;
  for (const g of GOLPES) {
    if (g.mao !== mao) continue;
    const d = t - g.t;
    if (d <= 0 && d > -DESCE) { const k = 1 + d / DESCE; golpe = Math.max(golpe, k * k); }   // comes down faster and faster
    else if (d > 0 && d < VOLTA) golpe = Math.max(golpe, 1 - ease(d / VOLTA));
  }
  return { subida: t >= MAOS_ATE ? 1 : ease((t - from) / dur), golpe };
}
/** hands whose strike lands in (t0, t1] — for the sound, the camera jolt and the red flash */
export function golpesEntre(t0: number, t1: number): number[] {
  const out: number[] = [];
  for (const g of GOLPES) if (g.t > t0 && g.t <= t1) out.push(g.mao);
  return out;
}
/** Was it the Carniceiro? The death came from within reach of him, and he is not shut in a locker. */
export function foiOCarniceiro(from: { x?: number; z?: number } | undefined, m: Pick<MonsterLike, 'x' | 'z' | 'state'>): boolean {
  if (!from || from.x === undefined || from.z === undefined || m.state === 'inLocker') return false;
  return Math.hypot(from.x - m.x, from.z - m.z) <= MORTE_ALCANCE;
}
/** A key or click during the scene skips it, but only once the scream is over, and never while paused (a click on the pause menu is not a skip). */
export const podePular = (t: number, pausado = false): boolean => !pausado && t >= MORTE_PULAR;
