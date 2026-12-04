import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { W, idx, FLOOR, SOLID, type Pallet } from '../../sim/map';
import { PALLET_REST, type GameLike } from './anim';
import { PalletsView } from './pallets';

const mkGame = (beyond = FLOOR): GameLike => {
  const n = W * W, cells = [new Uint8Array(n).fill(SOLID), new Uint8Array(n).fill(SOLID)];
  for (let x = 3; x <= 7; x++) for (let z = 3; z <= 7; z++) cells[0][idx(x, z)] = FLOOR;
  cells[0][idx(7, 5)] = beyond;
  const pallets: Pallet[] = [{ id: 0, level: 0, cells: [[5, 5], [6, 5]], alongX: true, state: 'up' }];
  return { map: { cells, block: [new Uint8Array(n), new Uint8Array(n)], zoneOf: [new Int16Array(n), new Int16Array(n)], lockers: [], containers: [], pallets, zones: [], props: [] }, monster: { x: 20, y: 0, z: 20, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
};
const seeded = () => { let s = 3; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const mats = { wood: new THREE.MeshBasicMaterial(), dark: new THREE.MeshBasicMaterial() };
const mk = (g: GameLike) => new PalletsView(g, () => [0.3, 0.3, 0.3], mats, seeded());
const visible = (mesh: THREE.InstancedMesh) => {
  const m = new THREE.Matrix4(), s = new THREE.Vector3(); let n = 0;
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); s.setFromMatrixScale(m); if (s.x > 1e-3) n++; }
  return n;
};
const worldBox = (mesh: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.clone().applyMatrix4(m);
};

describe('barricadas', () => {
  it('em pé fica de pé; derrubada termina inclinada no ângulo de apoio', () => {
    const g = mkGame(), v = mk(g); v.update(1 / 60);
    expect(v.poseOf(0).angle).toBeLessThan(0.1);
    g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 });
    for (let i = 0; i < 30; i++) v.update(1 / 60);
    expect(v.poseOf(0).angle).toBeCloseTo(PALLET_REST, 2);
  });
  it('em pé fica dentro da célula inicial', () => {
    const v = mk(mkGame()); v.update(1 / 60);
    const b = worldBox(v.parts.boards.mesh, 0);
    expect(b.min.x).toBeGreaterThanOrEqual(4.95); expect(b.max.x).toBeLessThanOrEqual(6.0);
  });
  it('a inclinada não sai das 2 células', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 });
    for (let i = 0; i < 40; i++) v.update(1 / 60);
    const b = worldBox(v.parts.boards.mesh, 0);
    expect(b.min.x).toBeGreaterThanOrEqual(4.95); expect(b.max.x).toBeLessThanOrEqual(7.05);
    expect(b.min.z).toBeGreaterThanOrEqual(4.95); expect(b.max.z).toBeLessThanOrEqual(6.05);
    expect(b.max.y).toBeLessThan(1.3); expect(b.min.y).toBeGreaterThanOrEqual(-0.05);
  });
  it('mapa down sem evento: vai direto para o apoio', () => {
    const g = mkGame(); g.map.pallets[0].state = 'down';
    const v = mk(g); v.update(1 / 60);
    expect(v.poseOf(0).angle).toBeCloseTo(PALLET_REST, 2);
  });
  it('derrubada e quebrada em menos de 0,25 s termina como entulho baixo nas 2 células', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 });
    for (let i = 0; i < 3; i++) v.update(1 / 60);
    g.map.pallets[0].state = 'broken'; v.onEvent({ type: 'palletBreak', id: 0 });
    for (let i = 0; i < 90; i++) v.update(1 / 60);
    expect(v.poseOf(0).broken).toBe(true);
    expect(visible(v.parts.boards.mesh)).toBe(0);
    expect(visible(v.parts.pieces.mesh)).toBe(6);
    for (let i = 0; i < 6; i++) { const b = worldBox(v.parts.pieces.mesh, i); expect(b.max.y).toBeLessThan(0.4); expect(b.min.x).toBeGreaterThanOrEqual(4.9); expect(b.max.x).toBeLessThanOrEqual(7.1); expect(b.min.z).toBeGreaterThanOrEqual(4.9); expect(b.max.z).toBeLessThanOrEqual(6.1); }
  });
  it('treme enquanto o Carniceiro quebra e solta lascas', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down';
    Object.assign(g.monster, { x: 6, z: 6.2, state: 'breaking' });
    let shook = 0, chips = 0;
    for (let i = 0; i < 60; i++) { v.update(1 / 60); shook = Math.max(shook, v.poseOf(0).shake); chips = Math.max(chips, visible(v.parts.splinters.mesh)); }
    expect(shook).toBeGreaterThan(0.3); expect(chips).toBeGreaterThan(0);
  });
  it('apoio só aparece quando não há parede no fim', () => {
    for (const [beyond, want] of [[SOLID, 0], [FLOOR, 1]] as const) {
      const g = mkGame(beyond); g.map.cells[0][idx(4, 5)] = SOLID; g.map.pallets[0].state = 'down'; // wall at the standing end
      const v = mk(g); v.update(1 / 60);
      expect(visible(v.parts.crates.mesh)).toBe(want);
    }
  });
  it('volta a ficar em pé se o mapa voltar para up (vitrine)', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'broken'; v.update(1 / 60);
    g.map.pallets[0].state = 'up'; v.update(1 / 60);
    expect(v.poseOf(0).broken).toBe(false); expect(visible(v.parts.boards.mesh)).toBe(1); expect(visible(v.parts.pieces.mesh)).toBe(0);
  });
});

describe('barricadas: revisão', () => {
  it('pedaços não pulam de lugar ao pousar (no máximo 0,1 m por quadro)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      const g = mkGame(); g.map.pallets[0].state = 'down';
      const v = new PalletsView(g, () => [0.3, 0.3, 0.3], mats, rnd); v.update(1 / 60);
      g.map.pallets[0].state = 'broken'; v.onEvent({ type: 'palletBreak', id: 0 });
      const prev: THREE.Vector3[] = [];
      for (let f = 0; f < 120; f++) {
        v.update(1 / 60);
        for (let i = 0; i < 6; i++) {
          const m = new THREE.Matrix4(); v.parts.pieces.mesh.getMatrixAt(i, m); const p = new THREE.Vector3().setFromMatrixPosition(m);
          if (prev[i]) expect(Math.hypot(p.x - prev[i].x, p.z - prev[i].z), `semente ${seed} quadro ${f}`).toBeLessThan(0.1);
          prev[i] = p;
        }
      }
      for (let i = 0; i < 6; i++) { const b = worldBox(v.parts.pieces.mesh, i); expect(b.max.y).toBeLessThan(0.4); expect(b.min.z).toBeGreaterThanOrEqual(4.9); expect(b.max.z).toBeLessThanOrEqual(6.1); }
    }
  });
  it('levanta poeira quando bate no chão, e ela some', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 });
    let seen = 0; for (let i = 0; i < 30; i++) { v.update(1 / 60); seen = Math.max(seen, visible(v.parts.dust.mesh)); }
    expect(seen).toBeGreaterThan(3);
    for (let i = 0; i < 150; i++) v.update(1 / 60);
    expect(visible(v.parts.dust.mesh)).toBe(0);
  });
});

describe('barricadas: lado de apoio', () => {
  it('em pé encosta no lado firme (parede), não num móvel baixo; cai para o móvel e ganha apoio', () => {
    const g = mkGame(); // cells (5,5),(6,5); (7,5) is the wall side, (4,5) a desk
    g.map.cells[0][idx(7, 5)] = SOLID; g.map.block[0][idx(4, 5)] = 3;
    const v = mk(g); v.update(1 / 60);
    const b = worldBox(v.parts.boards.mesh, 0);
    expect(b.min.x).toBeGreaterThan(6.0); // standing at the wall end of the gap
    g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 });
    for (let i = 0; i < 40; i++) v.update(1 / 60);
    expect(visible(v.parts.crates.mesh)).toBe(1);
  });
});

describe('barricadas: polimento', () => {
  it('golpes do Carniceiro a cada ~0,55 s', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down';
    Object.assign(g.monster, { x: 6, z: 6.2, state: 'breaking' });
    let hits = 0, last = 0;
    for (let i = 0; i < Math.round(2.2 * 60); i++) { v.update(1 / 60); const s = v.poseOf(0).shake; if (s > last + 0.5) hits++; last = s; }
    expect(hits).toBeGreaterThanOrEqual(4); expect(hits).toBeLessThanOrEqual(5);
  });
  it('parada não reenvia matrizes', () => {
    const g = mkGame(), v = mk(g);
    for (let i = 0; i < 5; i++) v.update(1 / 60);
    const ver = v.parts.boards.mesh.instanceMatrix.version;
    for (let i = 0; i < 5; i++) v.update(1 / 60);
    expect(v.parts.boards.mesh.instanceMatrix.version).toBe(ver);
    g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 }); v.update(1 / 60);
    expect(v.parts.boards.mesh.instanceMatrix.version).toBeGreaterThan(ver);
  });
  it('lascas param de deslizar no chão', () => {
    const g = mkGame(), v = mk(g); g.map.pallets[0].state = 'down'; v.update(1 / 60);
    g.map.pallets[0].state = 'broken'; v.onEvent({ type: 'palletBreak', id: 0 });
    const m = new THREE.Matrix4(); let a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < 40; i++) v.update(1 / 60);
    let moving = 0;
    for (let k = 0; k < 40; k++) { v.parts.splinters.mesh.getMatrixAt(k, m); a = new THREE.Vector3().setFromMatrixPosition(m); if (a.lengthSq() && a.y < 0.05) { v.update(1 / 60); v.parts.splinters.mesh.getMatrixAt(k, m); b.setFromMatrixPosition(m); if (b.lengthSq() && Math.hypot(b.x - a.x, b.z - a.z) > 0.02) moving++; } }
    expect(moving).toBe(0);
  });
});
