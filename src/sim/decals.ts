import { W, SOLID, B_NONE, idx, isOpen, type GameMap } from './map';
import { hash2, type DecalDef, type Face, type Wear } from './visual';
import { decalById, type DecalWhere } from '../render/textureSet';

/**
 * Where wear decals fit, and the ones the map spreads by itself. Decals use the textures' density (32 px = 1 m), so a
 * 64 px crack needs 2 m of straight wall. A decal never crosses a corner, a door, a window, the edge of the floor or stairs.
 */
const PX = 32;
const DIRS: Record<Exclude<Face, 'chao' | 'teto'>, { wx: number; wz: number; ax: number; az: number }> = {
  // (wx, wz): where the wall is from the floor cell; (ax, az): the way a wide decal runs along that wall
  n: { wx: 0, wz: -1, ax: 1, az: 0 }, s: { wx: 0, wz: 1, ax: 1, az: 0 },
  l: { wx: 1, wz: 0, ax: 0, az: 1 }, o: { wx: -1, wz: 0, ax: 0, az: 1 },
};
const onWall = (w: DecalWhere) => w === 'topo' || w === 'meio' || w === 'rodape';
/** Height of a wall decal's centre above its floor (m): under the ceiling, around eye height, or on the skirting. */
export function decalHeight(where: DecalWhere, h: number, scale: number): number {
  const half = (h * scale) / PX / 2;
  return where === 'topo' ? 3.2 - half : where === 'rodape' ? half : 1.6;
}

const floorCell = (map: GameMap, level: number, x: number, z: number) =>
  isOpen(map, level, x, z) && map.ramp[idx(x, z)] === 0 && map.block[level][idx(x, z)] === B_NONE;
const isDoorway = (map: GameMap, level: number, x: number, z: number) => map.doorways.some((d) => d.level === level && d.cx === x && d.cz === z);
const hasCeiling = (map: GameMap, level: number, x: number, z: number) => {
  const yard = map.zones.find((zz) => zz.kind === 'yard')?.id ?? -2;
  return !(level === 0 && map.zoneOf[0][idx(x, z)] === yard);
};

/** The cells a decal covers (floor cells; for a wall decal, the floor cells in front of the wall), or null when it does not fit. */
export function fitDecal(map: GameMap, d: DecalDef): { cells: number[] } | null {
  const t = decalById(d.id);
  if (!t) return null;
  const wc = Math.max(1, Math.ceil((t.w * d.scale) / PX - 0.01)), hc = Math.max(1, Math.ceil((t.h * d.scale) / PX - 0.01));
  const cells: number[] = [];
  if (d.face === 'chao' || d.face === 'teto') {
    if (t.where !== (d.face === 'chao' ? 'chao' : 'teto')) return null;
    const [cw, ch] = d.rot % 2 ? [hc, wc] : [wc, hc];
    for (let z = d.z; z < d.z + ch; z++) for (let x = d.x; x < d.x + cw; x++) {
      // on the floor nothing may stand on it; on the ceiling only the cell must be roofed
      if (d.face === 'chao' ? !floorCell(map, d.level, x, z) : !isOpen(map, d.level, x, z) || map.ramp[idx(x, z)] !== 0 || !hasCeiling(map, d.level, x, z)) return null;
      cells.push(idx(x, z));
    }
    return { cells };
  }
  if (!onWall(t.where)) return null;
  const dir = DIRS[d.face];
  const exit = map.exit;
  for (let k = 0; k < wc; k++) {
    const x = d.x + dir.ax * k, z = d.z + dir.az * k, bx = x + dir.wx, bz = z + dir.wz;
    if (!isOpen(map, d.level, x, z) || map.ramp[idx(x, z)] !== 0 || isDoorway(map, d.level, x, z)) return null;
    if (bx < 0 || bz < 0 || bx >= W || bz >= W || map.cells[d.level][idx(bx, bz)] !== SOLID) return null;
    if (d.level === 0 && exit.cx === bx && exit.cz === bz) return null;
    cells.push(idx(x, z));
  }
  return { cells };
}

// automatic wear: base chance per candidate place, per group of decals
interface Group { ids: string[]; where: 'parede' | 'chao' | 'teto'; rate: number; only?: 'transit' }
const GROUPS: Group[] = [
  { ids: ['racha_p', 'racha_m', 'racha_g'], where: 'parede', rate: 0.035 },
  { ids: ['infiltra_1', 'infiltra_2'], where: 'parede', rate: 0.01 },
  { ids: ['mofo_1', 'mofo_2'], where: 'parede', rate: 0.015 },
  { ids: ['sangue_respingo'], where: 'parede', rate: 0.006 },
  { ids: ['papel'], where: 'parede', rate: 0.008 },
  { ids: ['mancha_1', 'mancha_2', 'mancha_3'], where: 'chao', rate: 0.03, only: 'transit' },
  { ids: ['sangue_poca', 'sangue_arrasto'], where: 'chao', rate: 0.006 },
  { ids: ['arrasto'], where: 'chao', rate: 0.006, only: 'transit' },
  { ids: ['goteira'], where: 'teto', rate: 0.004 },
];
const MULT: Record<Wear, number> = { nenhum: 0, pouco: 1, muito: 2.5 };
const SCALES = [0.75, 1, 1.25];
const FACES = ['n', 's', 'l', 'o'] as const;

/** Taken spots: floor cells, ceiling cells and wall faces, by level. */
export const spotKeys = (map: GameMap, d: DecalDef, cells: number[]) => cells.map((i) => `${d.level}:${d.face === 'chao' ? 'c' : d.face === 'teto' ? 't' : d.face}:${i}`);

/** The decals the map spreads by itself: same map, same decals; a pick depends only on its own place and the seed. */
export function autoDecals(map: GameMap): DecalDef[] {
  const { seed, wear } = map.visual, mult = MULT[wear];
  if (!mult) return [];
  const out: DecalDef[] = [], taken = new Set<string>();
  const transit = (level: number, x: number, z: number) => {
    const zone = map.zones[map.zoneOf[level][idx(x, z)]];
    return zone?.kind === 'corridor' || map.doorways.some((d) => d.level === level && Math.abs(d.cx - x) + Math.abs(d.cz - z) <= 2);
  };
  const tryPlace = (d: DecalDef) => {
    const fit = fitDecal(map, d);
    if (!fit) return;
    const keys = spotKeys(map, d, fit.cells);
    if (keys.some((k) => taken.has(k))) return;
    keys.forEach((k) => taken.add(k)); out.push(d);
  };
  for (let level = 0; level < 2; level++) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    if (!isOpen(map, level, x, z) || map.ramp[idx(x, z)] !== 0) continue;
    const at = level * 4096 + idx(x, z);
    GROUPS.forEach((g, gi) => {
      const faces: Face[] = g.where === 'parede' ? [...FACES] : [g.where === 'chao' ? 'chao' : 'teto'];
      faces.forEach((face, fi) => {
        if (g.only === 'transit' && !transit(level, x, z)) return;
        const salt = gi * 16 + fi;
        if (hash2(seed, at, salt) >= g.rate * mult) return;
        const id = g.ids[Math.floor(hash2(seed + 1, at, salt) * g.ids.length)];
        const wall = g.where === 'parede';
        tryPlace({
          level, x, z, face, id,
          rot: wall ? 0 : (Math.floor(hash2(seed + 2, at, salt) * 4) as 0 | 1 | 2 | 3),
          flip: hash2(seed + 3, at, salt) < 0.5,
          scale: SCALES[Math.floor(hash2(seed + 4, at, salt) * SCALES.length)],
        });
      });
    });
  }
  return out;
}

/** The decals drawn on a map: the hand-placed ones, then the automatic ones that do not overlap them. */
export function allDecals(map: GameMap): DecalDef[] {
  const taken = new Set<string>(), hand: DecalDef[] = [];
  for (const d of map.visual.decals) {
    const fit = fitDecal(map, d);
    if (!fit) continue;
    spotKeys(map, d, fit.cells).forEach((k) => taken.add(k)); hand.push(d);
  }
  const auto = autoDecals(map).filter((d) => !spotKeys(map, d, fitDecal(map, d)!.cells).some((k) => taken.has(k)));
  return [...hand, ...auto];
}
