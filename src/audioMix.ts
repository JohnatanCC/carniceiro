/**
 * The monsters' voices, kept from wearing on the ear: the Carniceiro's screams and roars and every sound of the
 * Retorcidos were loud and came again and again, the same take at the same pitch. Each voice here has a gap (s): the
 * same sound asked for again sooner is skipped (a pack of Retorcidos crying together is one cry, a flurry of blows one
 * roar); each time it plays at a slightly different pitch and level, and a sound with takes never plays the same take
 * twice running.
 */
export interface Voz { /** the least time between two of it (s) */ gap: number; /** pitch spread: the rate is times 1 ± this */ tom: number }
export const VOZES: Record<string, Voz> = {
  // the Carniceiro
  roar1: { gap: 1.6, tom: 0.1 }, roar2: { gap: 1.6, tom: 0.1 }, scream1: { gap: 5, tom: 0.08 }, scream3: { gap: 5, tom: 0.08 }, growl: { gap: 3, tom: 0.06 },
  // the Retorcidos and the Lâmina
  retGrito: { gap: 3, tom: 0.1 }, lamGrito: { gap: 3, tom: 0.08 }, retAcorda: { gap: 2, tom: 0.08 }, retLevanta: { gap: 2, tom: 0.08 },
  retBote: { gap: 1.2, tom: 0.1 }, retDor: { gap: 0.9, tom: 0.12 }, retCai: { gap: 1.2, tom: 0.08 }, retAgonia: { gap: 2.5, tom: 0.06 }, retPasso: { gap: 0.3, tom: 0.12 },
};
/** how much quieter a voice plays at most, at random (times 1 − this … 1) */
export const VOZ_NIVEL = 0.25;

export class Vozes {
  private last = new Map<string, number>(); private lastTake = new Map<string, number>();
  constructor(private rnd: () => number = Math.random) {}
  /**
   * Whether `name` may sound at `now` (s), and if so how: the rate and level to multiply by, and which of its `takes`
   * to use (−1 when it has none). A sound that is no voice always plays, as it is.
   */
  tocar(name: string, now: number, takes = 0): { rate: number; vol: number; take: number } | null {
    const v = VOZES[name];
    const take = takes > 1 ? this.outro(name, takes) : takes === 1 ? 0 : -1;
    if (!v) return { rate: 1, vol: 1, take };
    const t0 = this.last.get(name);
    if (t0 !== undefined && now - t0 < v.gap) return null;
    this.last.set(name, now);
    if (take >= 0) this.lastTake.set(name, take);
    return { rate: 1 + (this.rnd() * 2 - 1) * v.tom, vol: 1 - this.rnd() * VOZ_NIVEL, take };
  }
  /** a take other than the last one played */
  private outro(name: string, takes: number): number {
    const prev = this.lastTake.get(name), k = Math.floor(this.rnd() * (prev === undefined ? takes : takes - 1));
    return prev === undefined || k < prev ? k : k + 1;
  }
}
