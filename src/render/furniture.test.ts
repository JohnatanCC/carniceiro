import { describe, it, expect } from 'vitest';
import { buildMap, H, idx } from '../sim/map';
import { rng } from '../sim/rng';
import { GeoBuilder } from './builder';
import { clusters, deskFacing, buildFurniture, furnitureBoxes } from './furniture';

const map = buildMap(1);

describe('móveis', () => {
  it('blocos de mesa e de pilastra viram um móvel só', () => {
    const cs = clusters(map, ['table', 'pillar']);
    const n = map.props.filter((p) => p.kind === 'table' || p.kind === 'pillar').length;
    expect(cs.reduce((a, c) => a + c.cells.length, 0)).toBe(n);
    expect(cs.some((c) => c.cells.length > 1)).toBe(true);
    for (const c of cs) for (const [x, z] of c.cells) { expect(x).toBeGreaterThanOrEqual(c.x0); expect(x).toBeLessThanOrEqual(c.x1); expect(z).toBeGreaterThanOrEqual(c.z0); expect(z).toBeLessThanOrEqual(c.z1); }
  });
  it('carteiras olham para a mesa da sala', () => {
    let checked = 0;
    for (const d of map.props.filter((p) => p.kind === 'desk')) {
      const zone = map.zoneOf[d.level][idx(d.cx, d.cz)];
      const tables = map.props.filter((t) => t.kind === 'table' && t.level === d.level && map.zoneOf[t.level][idx(t.cx, t.cz)] === zone);
      if (!tables.length) continue;
      const t = tables.reduce((a, b) => (Math.hypot(b.cx - d.cx, b.cz - d.cz) < Math.hypot(a.cx - d.cx, a.cz - d.cz) ? b : a));
      const [dx, dz] = deskFacing(map, d);
      if (dx) expect(Math.sign(t.cx - d.cx)).toBe(dx); else expect(Math.sign(t.cz - d.cz)).toBe(dz);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });
  it('direção sempre em eixo', () => {
    for (const d of map.props.filter((p) => p.kind === 'desk')) { const [dx, dz] = deskFacing(map, d); expect(Math.abs(dx) + Math.abs(dz)).toBe(1); }
  });
  it('nenhum móvel sai das suas células', () => {
    const boxes = furnitureBoxes(map);
    expect(boxes.length).toBeGreaterThan(100);
    for (const b of boxes) {
      const xs = b.cells.map((c) => c[0]), zs = b.cells.map((c) => c[1]);
      expect(b.min[0]).toBeGreaterThanOrEqual(Math.min(...xs) - 0.02); expect(b.max[0]).toBeLessThanOrEqual(Math.max(...xs) + 1.02);
      expect(b.min[2]).toBeGreaterThanOrEqual(Math.min(...zs) - 0.02); expect(b.max[2]).toBeLessThanOrEqual(Math.max(...zs) + 1.02);
      expect(b.min[1]).toBeGreaterThanOrEqual(b.level * H - 0.01);
    }
  });
  it('buildFurniture gera geometria para todos os tipos', () => {
    const L = () => [0.3, 0.3, 0.3] as [number, number, number];
    const B = { wood: new GeoBuilder(L), metal: new GeoBuilder(L), concrete: new GeoBuilder(L), cloth: new GeoBuilder(L), dark: new GeoBuilder(L) };
    buildFurniture(map, B, rng(1));
    for (const [k, b] of Object.entries(B)) expect(b.empty, k).toBe(false);
  });
});
