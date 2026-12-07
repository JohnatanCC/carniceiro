/**
 * The bone contract between the Retorcido's Blockbench model and the game: the game finds bones by these names and
 * turns them every frame. The model may have more bones and cubes; fingers (`dedo_esq_1`…) are found by prefix and
 * are optional. `lamina` carries the scythe blade and `lamina_ponta` marks its tip. The Lâmina Mortal's model
 * (lamina-mortal.bbmodel) follows the same contract: it has no fingers, and `garra_esq` / `garra_dir` (optional) mark the tips of the blades it has for hands.
 */
export const LADOS = ['esq', 'dir'] as const;
export type Lado = (typeof LADOS)[number];
export const OSSOS: string[] = [
  'quadril', 'coluna', 'peito', 'pescoco', 'cabeca', 'lamina', 'lamina_ponta',
  ...LADOS.flatMap((s) => [`braco_${s}`, `antebraco_${s}`, `mao_${s}`, `perna_${s}`, `canela_${s}`, `pe_${s}`]),
];
export const PREFIXO_DEDO = 'dedo_';
/** the bones the blade is made of: the game never turns them, so they may be rotated freely in the file */
const LIVRES = new Set(['lamina', 'lamina_ponta']);
/**
 * Bones the game animates that were saved rotated ([] = fine). The animation assumes they rest unrotated, so a rotated
 * one bends the limb away from where the steps and the hands are computed: rotate the cubes inside the group instead.
 */
export function ossosGirados(bones: Iterable<{ name: string; rotation: readonly number[] }>): string[] {
  const out: string[] = [];
  for (const b of bones) if ((OSSOS.includes(b.name) || b.name.startsWith(PREFIXO_DEDO)) && !LIVRES.has(b.name) && b.rotation.some((r) => Math.abs(r) > 1e-3)) out.push(b.name);
  return out;
}
/** Names of the contract bones missing from a model ([] = fine). */
export function ossosFaltando(nomes: Iterable<string>): string[] {
  const have = new Set(nomes);
  return OSSOS.filter((n) => !have.has(n));
}
