/**
 * The bone contract between the Carniceiro's Blockbench model and the game: the game finds bones by these names.
 * The model may have more bones and cubes; hair strands, cloth strips and fingers are found by prefix and are optional.
 */
export const CORPOS = ['topo', 'esq', 'dir'] as const;
export type Corpo = (typeof CORPOS)[number];
/** arms the game drives on each body (the side bodies may carry more: they just hang) */
export const BRACOS: Record<Corpo, number> = { topo: 2, esq: 4, dir: 4 };
/** the hands that come out of the goo in the death scene; the first TESOURAS hold scissors (a second blade that opens) */
export const MAOS_MORTE = 6, TESOURAS = 3;

export const OSSOS: string[] = [
  'base',
  ...CORPOS.flatMap((c) => [`tronco_${c}`, `peito_${c}`, `pescoco_${c}`, `cabeca_${c}`, `queixo_${c}`,
    ...Array.from({ length: BRACOS[c] }, (_, k) => [`ombro_${c}_${k + 1}`, `cotovelo_${c}_${k + 1}`, `mao_${c}_${k + 1}`]).flat()]),
  ...Array.from({ length: MAOS_MORTE }, (_, j) => [`morte_${j + 1}`, `morte_cotovelo_${j + 1}`, `morte_mao_${j + 1}`, `morte_ferramenta_${j + 1}`]).flat(),
  ...Array.from({ length: TESOURAS }, (_, j) => `morte_lamina_${j + 1}`),
];
/** optional families: each strand and strip has a child named `<name>_ponta` */
export const PREFIXOS = { mecha: 'mecha_', tira: 'tira_', dedo: 'dedo_', polegar: 'polegar_' } as const;

/** Names of the contract bones missing from a model ([] = fine). */
export function ossosFaltando(nomes: Iterable<string>): string[] {
  const have = new Set(nomes);
  return OSSOS.filter((n) => !have.has(n));
}
