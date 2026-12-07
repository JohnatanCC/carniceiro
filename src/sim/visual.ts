/**
 * The look of a map that is not gameplay: its visual seed (texture variations, automatic wear), how much automatic wear
 * it gets, and the wear decals placed by hand. Every pick hashes the seed with a place, never a running sequence:
 * changing one wall never reshuffles the rest, and every player computes the same look from the map alone.
 */
export type Wear = 'nenhum' | 'pouco' | 'muito';
/** a decal lies on the floor, the ceiling, or a wall face: n faces −Z, s +Z, l (leste) +X, o (oeste) −X */
export type Face = 'chao' | 'teto' | 'n' | 's' | 'l' | 'o';
/**
 * A wear decal. (x, z) is a floor cell; for a wall decal it is the floor cell in front of the wall, and the wall is on
 * its `face` side; a wide decal runs on along the wall (or over the floor) from there.
 */
export interface DecalDef { level: number; x: number; z: number; face: Face; id: string; rot: 0 | 1 | 2 | 3; flip: boolean; scale: number }
export interface MapVisual { seed: number; wear: Wear; decals: DecalDef[] }
export const DEFAULT_VISUAL: MapVisual = { seed: 1, wear: 'pouco', decals: [] };

/** Integer hash of (seed, x, y) → [0, 1). */
export function hash2(seed: number, x: number, y: number): number {
  let h = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(x | 0, 0x165667b1) ^ Math.imul(y | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Which variation a 2 m block shows: about 80 % a, 12 % b, 8 % c. */
export function variantAt(seed: number, level: number, bx: number, bz: number): 'a' | 'b' | 'c' {
  const r = hash2(seed + level * 7919, bx, bz);
  return r < 0.8 ? 'a' : r < 0.92 ? 'b' : 'c';
}
/** A stable positive seed from a text (an old map's id). */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 2147483646) + 1;
}
