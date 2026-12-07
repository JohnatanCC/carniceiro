/**
 * The bone contract between the Retorcido's Blockbench model and the game: the game finds bones by these names and
 * turns them every frame. The model may have more bones and cubes; fingers (`dedo_esq_1`…) are found by prefix and
 * are optional. `lamina` carries the scythe blade and `lamina_ponta` marks its tip.
 */
export const LADOS = ['esq', 'dir'] as const;
export type Lado = (typeof LADOS)[number];
export const OSSOS: string[] = [
  'quadril', 'coluna', 'peito', 'pescoco', 'cabeca', 'lamina', 'lamina_ponta',
  ...LADOS.flatMap((s) => [`braco_${s}`, `antebraco_${s}`, `mao_${s}`, `perna_${s}`, `canela_${s}`, `pe_${s}`]),
];
export const PREFIXO_DEDO = 'dedo_';
/** Names of the contract bones missing from a model ([] = fine). */
export function ossosFaltando(nomes: Iterable<string>): string[] {
  const have = new Set(nomes);
  return OSSOS.filter((n) => !have.has(n));
}
