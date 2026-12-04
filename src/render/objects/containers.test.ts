import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { W, FLOOR, SOLID, idx, type Container } from '../../sim/map';
import type { GameLike } from './anim';
import { ContainersView } from './containers';

const mkGame = (): GameLike => {
  const n = W * W, cells = [new Uint8Array(n).fill(SOLID), new Uint8Array(n).fill(SOLID)];
  for (let x = 3; x <= 9; x++) for (let z = 3; z <= 9; z++) cells[0][idx(x, z)] = FLOOR;
  const block = [new Uint8Array(n), new Uint8Array(n)];
  const containers: Container[] = [
    { id: 0, level: 0, cx: 5, cz: 5, kind: 'gaveta', loot: null, searched: false, zone: 0 },
    { id: 1, level: 0, cx: 8, cz: 5, kind: 'armario', loot: null, searched: false, zone: 0 },
  ];
  return { map: { cells, block, zoneOf: [new Int16Array(n), new Int16Array(n)], lockers: [], containers, pallets: [], zones: [], props: [] }, monster: { x: 20, y: 0, z: 20, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
};
const mats = { wood: new THREE.MeshBasicMaterial(), dark: new THREE.MeshBasicMaterial(), cabinet: new THREE.MeshBasicMaterial() };
const mk = (g: GameLike) => new ContainersView(g, () => [0.3, 0.3, 0.3], mats);
const run = (v: ContainersView, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) v.update(1 / 60); };

describe('recipientes de busca', () => {
  it('abre com o progresso e volta quando cancela', () => {
    const g = mkGame(), v = mk(g);
    g.player.action = { kind: 'search', progress: 0.6, target: 0 }; v.update(1 / 60);
    expect(v.openness(0)).toBeLessThan(0.15); // eases open, no pop
    run(v, 0.2);
    expect(v.openness(0)).toBeCloseTo(0.66, 2);
    g.player.action = null; run(v, 0.3);
    expect(v.openness(0)).toBeLessThan(0.01);
  });
  it('procurado fica entreaberto', () => {
    const g = mkGame(), v = mk(g); g.map.containers[1].searched = true; run(v, 1);
    expect(v.openness(1)).toBeCloseTo(0.35, 2);
  });
  it('trocar de recipiente fecha o anterior e abre o novo', () => {
    const g = mkGame(), v = mk(g);
    g.player.action = { kind: 'search', progress: 0.5, target: 0 }; run(v, 0.1);
    g.player.action = { kind: 'search', progress: 0.1, target: 1 }; run(v, 0.5);
    expect(v.openness(0)).toBe(0); expect(v.openness(1)).toBeGreaterThan(0);
  });
  it('frente virada para a célula livre', () => {
    const g = mkGame(), c = g.map.containers[0];
    for (const [dx, dz] of [[0, 1], [0, -1], [-1, 0]]) g.map.cells[0][idx(c.cx + dx, c.cz + dz)] = SOLID; // only +x is free
    const v = mk(g); v.update(1 / 60);
    const m = new THREE.Matrix4(); v.parts.drawerBody.mesh.getMatrixAt(0, m);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(m);
    expect(fwd.x).toBeCloseTo(1, 3);
  });
  it('a gaveta de cima desliza para a frente e as portas do armário abrem para lados opostos', () => {
    const g = mkGame(), v = mk(g);
    g.player.action = { kind: 'search', progress: 1, target: 0 }; run(v, 0.3);
    const m = new THREE.Matrix4(); v.parts.drawer.mesh.getMatrixAt(0, m);
    expect(new THREE.Vector3().setFromMatrixPosition(m).z).toBeGreaterThan(5.5 + 0.43 + 0.4);
    g.player.action = { kind: 'search', progress: 1, target: 1 }; run(v, 0.3);
    const tips = [0, 1].map((k) => { v.parts.doors.mesh.getMatrixAt(2 * 1 + k, m); return new THREE.Vector3(0.44, 0.9, 0).applyMatrix4(m); });
    expect(tips[0].z).toBeGreaterThan(5.5 + 0.45 + 0.2); expect(tips[1].z).toBeGreaterThan(5.5 + 0.45 + 0.2);
    expect(Math.sign(tips[0].x - 8.5)).not.toBe(Math.sign(tips[1].x - 8.5));
  });
});
