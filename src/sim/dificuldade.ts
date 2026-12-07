import type { Lamp } from './map';

/**
 * A dificuldade. No Pesadelo: um golpe do pesadelo tira PESADELO_GOLPE barras (todas), só uma lâmpada em cada
 * 1/LUZES_ACESAS fica acesa, só a música de perseguição toca (nada de raio de terror) e o Carniceiro, perseguindo
 * alguém a TELEPORTE_DIST m ou mais, salta para o armário mais perto dele (uma vez a cada TELEPORTE_RECARGA s).
 */
export type Dificuldade = 'normal' | 'pesadelo';
export const DIFICULDADES: Dificuldade[] = ['normal', 'pesadelo'];
export const DIF_NAMES: Record<Dificuldade, string> = { normal: 'Normal', pesadelo: 'Pesadelo' };
export const PESADELO_GOLPE = 4, GOLPE = 2;
export const TELEPORTE_DIST = 24, TELEPORTE_RECARGA = 20;
export const LUZES_ACESAS = 0.25;

/** Apaga a maioria das lâmpadas (as luminárias ficam, mortas): uma em cada quatro, espalhadas pela ordem do mapa. */
export function apagarLuzes(lamps: Lamp[]) {
  const passo = Math.round(1 / LUZES_ACESAS);
  lamps.forEach((l, i) => { if (i % passo !== 0) l.power = 0; });
}
/** A música que toca com o pesadelo nesta faixa do raio de terror: no Pesadelo, só a perseguição. */
export const bandaNaDificuldade = (band: number | null, dif: Dificuldade): number | null => (dif === 'pesadelo' && band !== 3 ? null : band);
