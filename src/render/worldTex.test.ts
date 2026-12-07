import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { parseLayout, type LayoutDef } from '../sim/layout';
import { W } from '../sim/map';
import { buildWorld, isWallMat } from './world';
import type { Textures } from './textures';

const tex = new Proxy({}, { get: () => new THREE.Texture() }) as Textures;
const flat = () => [0.5, 0.5, 0.5] as [number, number, number];
const pad = (rows: string[], fill = '#'): string[] => { const out = rows.map((r) => r.padEnd(W, fill)); while (out.length < W) out.push(fill.repeat(W)); return out; };
const ROWS = ['########', '#......#', '#......#', '#......#', '########'];
const def = (extra: Partial<LayoutDef> = {}): LayoutDef => ({
  floors: [pad(ROWS), pad([])], zones: [], ramps: [], marks: {},
  spawn: { x: 2.5, z: 2.5, yaw: 0 }, monsterSpawn: { level: 0, x: 3.5, z: 2.5 }, exit: { x: 1.5, z: 1.5, cx: 0, cz: 1 },
  // every wall the green half wall ('a'), floors the default
  paint: [pad(['aaaaaaaa', 'a      a', 'a      a', 'a      a', 'aaaaaaaa'], ' '), pad([], ' ')], ...extra,
});
const meshesOf = (g: THREE.Group, m: THREE.Material) => g.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).material === m);
const maxY = (ms: THREE.Mesh[]) => Math.max(...ms.map((m) => { const p = m.geometry.getAttribute('position'); let y = -Infinity; for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i)); return y; }));

describe('world with the pixel-art textures', () => {
  it('a half wall is a dado up to 1.2 m and tinted plaster above it', () => {
    const w = buildWorld(parseLayout(def(), []), tex, { light: flat, exit: false });
    const dado = Object.keys(w.mats).filter((k) => /^surf:barrado_[abc]:697b70$/.test(k)), plaster = Object.keys(w.mats).filter((k) => /^surf:reboco_[abc]:c4bea6$/.test(k));
    expect(dado.length).toBeGreaterThan(0); expect(plaster.length).toBeGreaterThan(0);
    expect(maxY(dado.flatMap((k) => meshesOf(w.group, w.mats[k])))).toBeCloseTo(1.2);
  });
  it('wall texture runs 2 m per repeat, from the floor up', () => {
    const w = buildWorld(parseLayout(def(), []), tex, { light: flat, exit: false });
    const k = Object.keys(w.mats).find((key) => key.startsWith('surf:barrado_'))!, g = meshesOf(w.group, w.mats[k])[0].geometry;
    const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 2);
  });
  it('a decal placed by hand is drawn, and can be turned off', () => {
    const d = def({ decals: [{ level: 0, x: 2, z: 2, face: 'chao', id: 'mancha_1', rot: 0, flip: false, scale: 1 }], wear: 'nenhum' });
    expect(buildWorld(parseLayout(d, []), tex, { light: flat, exit: false }).mats['decal:mancha_1']).toBeDefined();
    expect(buildWorld(parseLayout(d, []), tex, { light: flat, exit: false, decals: false }).mats['decal:mancha_1']).toBeUndefined();
  });
  it('tells wall materials apart, so the editor can cut the walls', () => {
    const w = buildWorld(parseLayout(def(), []), tex, { light: flat, exit: false });
    const walls = Object.keys(w.mats).filter(isWallMat);
    expect(walls.some((k) => k.startsWith('surf:barrado_'))).toBe(true);
    expect(walls.some((k) => k.startsWith('surf:ladrilho_'))).toBe(false);
    expect(isWallMat('decal:racha_p')).toBe(true); expect(isWallMat('decal:mancha_1')).toBe(false); expect(isWallMat('surf:forro_a:ffffff')).toBe(false);
  });
  it('a window sill in a half wall is dado, not plaster', () => {
    const rows = ['###W####', '#......#', '#......#', '#......#', '########'];
    const w = buildWorld(parseLayout(def({ floors: [pad(rows), pad([])] }), []), tex, { light: flat, exit: false });
    const sill = Object.keys(w.mats).filter((k) => k.startsWith('surf:barrado_')).flatMap((k) => meshesOf(w.group, w.mats[k])).some((m) => {
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 1e-6 && Math.abs(p.getX(i) - 3) < 1e-6 && Math.abs(p.getY(i) - 0.95) < 1e-6) return true;
      return false;
    });
    expect(sill).toBe(true);
  });
});
