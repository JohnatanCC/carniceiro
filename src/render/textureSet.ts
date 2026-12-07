/**
 * Every texture PNG of the game (src/assets/textures). Surfaces and materials are 64×64 px for 2×2 m (32 px per metre);
 * decals use the same density. The PNGs are the originals: scripts/gen-textures.ts only creates missing files.
 */
export const VARIANTS = ['a', 'b', 'c'] as const;
export type Variant = (typeof VARIANTS)[number];

export type SurfaceKind = 'parede' | 'piso' | 'teto';
export const SURFACES = [
  { id: 'reboco', kind: 'parede', name: 'Reboco' },
  { id: 'barrado', kind: 'parede', name: 'Barrado' },
  { id: 'azulejo', kind: 'parede', name: 'Azulejo' },
  { id: 'tijolo', kind: 'parede', name: 'Tijolo' },
  { id: 'concreto', kind: 'parede', name: 'Concreto' },
  { id: 'lambri', kind: 'parede', name: 'Lambri' },
  { id: 'chapa', kind: 'parede', name: 'Chapa de metal' },
  { id: 'ladrilho', kind: 'piso', name: 'Ladrilho xadrez' },
  { id: 'granilite', kind: 'piso', name: 'Granilite' },
  { id: 'taco', kind: 'piso', name: 'Taco' },
  { id: 'cimento', kind: 'piso', name: 'Cimento queimado' },
  { id: 'linoleo', kind: 'piso', name: 'Linóleo' },
  { id: 'carpete', kind: 'piso', name: 'Carpete' },
  { id: 'grade', kind: 'piso', name: 'Grade metálica' },
  { id: 'terra', kind: 'piso', name: 'Terra' },
  { id: 'grama', kind: 'piso', name: 'Grama rala' },
  { id: 'forro', kind: 'teto', name: 'Forro' },
] as const satisfies readonly { id: string; kind: SurfaceKind; name: string }[];
export type SurfaceId = (typeof SURFACES)[number]['id'];

export const MATERIALS = [
  { id: 'madeira', name: 'Madeira de móvel' }, { id: 'metal', name: 'Metal pintado' }, { id: 'tecido', name: 'Tecido' },
  { id: 'cortica', name: 'Cortiça' }, { id: 'papel', name: 'Papel' },
] as const;
export type MaterialId = (typeof MATERIALS)[number]['id'];

/** where a decal may go: top of a wall (under the ceiling), the middle, the skirting, the floor, the ceiling */
export type DecalWhere = 'topo' | 'meio' | 'rodape' | 'chao' | 'teto';
export const DECALS = [
  { id: 'racha_p', w: 32, h: 32, where: 'meio', name: 'Rachadura pequena' },
  { id: 'racha_m', w: 64, h: 32, where: 'meio', name: 'Rachadura média' },
  { id: 'racha_g', w: 64, h: 64, where: 'meio', name: 'Rachadura grande' },
  { id: 'infiltra_1', w: 32, h: 64, where: 'topo', name: 'Infiltração' },
  { id: 'infiltra_2', w: 64, h: 64, where: 'topo', name: 'Infiltração larga' },
  { id: 'mofo_1', w: 32, h: 32, where: 'rodape', name: 'Mofo' },
  { id: 'mofo_2', w: 64, h: 32, where: 'rodape', name: 'Mofo largo' },
  { id: 'mancha_1', w: 32, h: 32, where: 'chao', name: 'Mancha' },
  { id: 'mancha_2', w: 64, h: 64, where: 'chao', name: 'Mancha grande' },
  { id: 'mancha_3', w: 128, h: 64, where: 'chao', name: 'Mancha comprida' },
  { id: 'sangue_respingo', w: 32, h: 32, where: 'meio', name: 'Respingo de sangue' },
  { id: 'sangue_poca', w: 64, h: 64, where: 'chao', name: 'Poça de sangue' },
  { id: 'sangue_arrasto', w: 128, h: 32, where: 'chao', name: 'Rastro de sangue' },
  { id: 'arrasto', w: 128, h: 32, where: 'chao', name: 'Marca de arrasto' },
  { id: 'papel', w: 32, h: 32, where: 'meio', name: 'Papel rasgado' },
  { id: 'goteira', w: 32, h: 32, where: 'teto', name: 'Goteira' },
] as const satisfies readonly { id: string; w: number; h: number; where: DecalWhere; name: string }[];
export type DecalId = (typeof DECALS)[number]['id'];
export const decalById = (id: string) => DECALS.find((d) => d.id === id);

/** texture key (and file name without .png) */
export const surfaceKey = (id: string, v: Variant) => `${id}_${v}`;
export const decalKey = (id: string) => `decal_${id}`;
export function textureKeys(): string[] {
  return [...SURFACES.flatMap((s) => VARIANTS.map((v) => surfaceKey(s.id, v))), ...MATERIALS.map((m) => m.id), ...DECALS.map((d) => decalKey(d.id))];
}
export const textureFiles = () => textureKeys().map((k) => `${k}.png`);
