import { describe, it, expect } from 'vitest';
import { parseLayout, type LayoutDef } from './layout';
import { W, buildMap, idx, FLOOR, SOLID } from './map';
import { fitDecal, autoDecals, allDecals } from './decals';
import type { DecalDef } from './visual';

const pad = (rows: string[]): string[] => { const out = rows.map((r) => r.padEnd(W, '#')); while (out.length < W) out.push('#'.repeat(W)); return out; };
/**
 * Row 1 is a room whose north wall (row 0) is straight from x=1 to x=10.
 * Row 4: a 1 m piece of wall at x=5 between two doors (x=4, x=6) of the wall on row 4, seen from the corridor on row 5.
 */
const ROWS = [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '####D#D#####',
  '#..........#',
  '############',
];
const def = (extra: Partial<LayoutDef> = {}): LayoutDef => ({
  floors: [pad(ROWS), pad([])], zones: [], ramps: [], marks: {},
  spawn: { x: 2.5, z: 2.5, yaw: 0 }, monsterSpawn: { level: 0, x: 5.5, z: 2.5 }, exit: { x: 1.5, z: 5.5, cx: 0, cz: 5 }, ...extra,
});
const D = (o: Partial<DecalDef>): DecalDef => ({ level: 0, x: 1, z: 1, face: 'n', id: 'racha_g', rot: 0, flip: false, scale: 1, ...o });

describe('fitDecal', () => {
  const map = parseLayout(def(), []);
  it('a 2 m crack on a straight 4 m wall takes two cells', () => {
    expect(fitDecal(map, D({ x: 2, z: 1 }))?.cells).toEqual([idx(2, 1), idx(3, 1)]);
  });
  it('does not fit on 1 m of wall between two doors', () => {
    expect(fitDecal(map, D({ x: 5, z: 5, face: 'n' }))).toBeNull();
    expect(fitDecal(map, D({ x: 5, z: 5, face: 'n', id: 'racha_p' }))?.cells).toEqual([idx(5, 5)]);
  });
  it('does not run past a corner', () => {
    expect(fitDecal(map, D({ x: 10, z: 1 }))).toBeNull();
  });
  it('a wall decal needs a solid wall on its side', () => {
    expect(fitDecal(map, D({ x: 2, z: 2, id: 'racha_p' }))).toBeNull();
  });
  it('a floor decal needs open floor under all of it', () => {
    expect(fitDecal(map, D({ x: 1, z: 1, face: 'chao', id: 'mancha_2' }))?.cells.length).toBe(4);
    expect(fitDecal(map, D({ x: 1, z: 3, face: 'chao', id: 'mancha_2' }))).toBeNull();
    // turned a quarter, the 4 × 2 m smear stands 2 × 4 and no longer fits in 3 rows
    expect(fitDecal(map, D({ x: 1, z: 1, face: 'chao', id: 'arrasto' }))?.cells.length).toBe(4);
    expect(fitDecal(map, D({ x: 1, z: 1, face: 'chao', id: 'arrasto', rot: 1 }))).toBeNull();
  });
  it('a decal goes only where its kind belongs', () => {
    expect(fitDecal(map, D({ x: 2, z: 2, face: 'chao', id: 'racha_p' }))).toBeNull();
    expect(fitDecal(map, D({ x: 2, z: 1, face: 'n', id: 'mancha_1' }))).toBeNull();
  });
  it('not on stairs', () => {
    const school = buildMap(1), r = school.ramps[0];
    expect(fitDecal(school, D({ x: r.x0 + 2, z: r.z0, face: 'chao', id: 'mancha_1' }))).toBeNull();
  });
});

describe('autoDecals', () => {
  it('none when wear is off', () => {
    expect(autoDecals({ ...buildMap(1), visual: { seed: 1, wear: 'nenhum', decals: [] } })).toEqual([]);
  });
  it('a few on the school, more with "muito", always the same', () => {
    const school = buildMap(1), little = autoDecals(school), lots = autoDecals({ ...school, visual: { ...school.visual, wear: 'muito' } });
    expect(little.length).toBeGreaterThanOrEqual(40); expect(little.length).toBeLessThanOrEqual(260);
    expect(lots.length).toBeGreaterThan(little.length);
    expect(autoDecals(school)).toEqual(little);
    for (const d of little) expect(fitDecal(school, d)).not.toBeNull();
  });
  it('changing one cell does not move wear far away', () => {
    const a = buildMap(1), b = buildMap(1);
    // wall up a floor cell of the courtyard ring corridor
    let cx = 0, cz = 0;
    for (let i = 0; i < W * W; i++) if (b.cells[0][i] === FLOOR && b.ramp[i] === 0) { cx = i % W; cz = Math.floor(i / W); if (cx > 20 && cz > 20) break; }
    b.cells[0][idx(cx, cz)] = SOLID;
    const far = (d: DecalDef) => Math.max(Math.abs(d.x - cx), Math.abs(d.z - cz)) > 6;
    expect(autoDecals(b).filter(far)).toEqual(autoDecals(a).filter(far));
  });
});

describe('allDecals', () => {
  it('a hand-placed decal takes its cells from the automatic ones', () => {
    const school = buildMap(1), auto = autoDecals(school), first = auto.find((d) => d.face === 'chao')!;
    const hand = D({ x: first.x, z: first.z, level: first.level, face: 'chao', id: 'mancha_1' });
    const all = allDecals({ ...school, visual: { ...school.visual, decals: [hand] } });
    expect(all[0]).toEqual(hand);
    expect(all.filter((d) => d.face === 'chao' && d.level === hand.level && d.x === hand.x && d.z === hand.z)).toEqual([hand]);
  });
});
