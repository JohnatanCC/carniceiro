import { describe, it, expect } from 'vitest';
import { buildMap, H, idx, isOpen } from '../sim/map';
import { rng } from '../sim/rng';
import { GeoBuilder } from './builder';
import { clusters, deskFacing, tableFront, shelfFacing, buildFurniture, furnitureBoxes } from './furniture';
import { ESCOLA_VELHA } from '../sim/escolaVelha';

/** the old school, furnished (the new one is furnished by the user in the editor) */
const map = buildMap(1, ESCOLA_VELHA);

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
  it('pátio: canteiro com árvore, poste, lixeira e bebedouro são desenhados', () => {
    const kinds = new Set(furnitureBoxes(map).map((b) => b.kind));
    for (const k of ['planter', 'post', 'bin', 'fountain', 'cabinet', 'plant', 'sofa', 'counter', 'showcase', 'skeleton', 'stand']) expect(kinds.has(k), k).toBe(true);
    const tree = furnitureBoxes(map).filter((b) => b.kind === 'planter');
    expect(tree.length).toBe(5);
    for (const t of tree) expect(t.max[1]).toBeGreaterThan(2.5); // a dead tree stands in it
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
    const B = { wood: new GeoBuilder(L), metal: new GeoBuilder(L), concrete: new GeoBuilder(L), cloth: new GeoBuilder(L), dark: new GeoBuilder(L), cabinet: new GeoBuilder(L), glass: new GeoBuilder(L) };
    buildFurniture(map, B, rng(1));
    for (const [k, b] of Object.entries(B)) expect(b.empty, k).toBe(false);
  });
});

describe('móveis: coerência da sala', () => {
  const zoneOf = (l: number, x: number, z: number) => map.zoneOf[l][idx(x, z)];
  it('carteiras da mesma sala olham todas para o mesmo lado, rumo à mesa', () => {
    const byRoom = new Map<string, string[]>();
    for (const d of map.props.filter((p) => p.kind === 'desk')) {
      const k = `${d.level}:${zoneOf(d.level, d.cx, d.cz)}`; (byRoom.get(k) ?? byRoom.set(k, []).get(k)!).push(deskFacing(map, d).join(','));
    }
    for (const [k, dirs] of byRoom) expect(new Set(dirs).size, k).toBe(1);
  });
  it('mesa do professor vira o painel para os alunos', () => {
    for (const c of clusters(map, ['table'])) {
      const desks = map.props.filter((p) => p.kind === 'desk' && p.level === c.level && zoneOf(p.level, p.cx, p.cz) === zoneOf(c.level, c.x0, c.z0));
      if (!desks.length) continue;
      const [fx, fz] = tableFront(map, c), mx = desks.reduce((a, d) => a + d.cx, 0) / desks.length - (c.x0 + c.x1) / 2, mz = desks.reduce((a, d) => a + d.cz, 0) / desks.length - (c.z0 + c.z1) / 2;
      expect(fx * mx + fz * mz, `mesa (${c.x0},${c.z0}) L${c.level}`).toBeGreaterThan(0);
    }
  });
  it('estantes de uma mesma fileira olham para o mesmo lado, nunca para a parede', () => {
    for (const c of clusters(map, ['shelf'])) {
      const alongX = c.x1 - c.x0 >= c.z1 - c.z0, rows = new Map<number, string[]>();
      for (const [x, z] of c.cells) {
        const [dx, dz] = shelfFacing(map, c, x, z);
        expect(alongX ? dx : dz).toBe(0);
        const k = alongX ? z : x; (rows.get(k) ?? rows.set(k, []).get(k)!).push(`${dx},${dz}`);
        if (c.cells.length > 1 && (alongX ? c.z0 === c.z1 : c.x0 === c.x1)) expect(isOpen(map, c.level, x + dx, z + dz), `estante (${x},${z})`).toBe(true);
      }
      for (const v of rows.values()) expect(new Set(v).size).toBe(1);
    }
  });
  it('camas ocupam suas duas células (2 m)', () => {
    const beds = furnitureBoxes(map).filter((b) => b.kind === 'bed');
    expect(beds.length).toBe(4);
    for (const b of beds) { expect(b.cells.length).toBe(2); expect(Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2])).toBeGreaterThan(1.7); }
  });
});
