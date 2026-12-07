import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { buildMap } from '../../sim/map';
import type { Textures } from '../textures';
import type { GameLike } from './anim';
import { Dynamic } from './index';
import { ESCOLA_VELHA } from '../../sim/escolaVelha';

const tex = new Proxy({}, { get: () => new THREE.Texture() }) as Textures;
const mkGame = (): GameLike => ({ map: buildMap(1, ESCOLA_VELHA), monster: { x: 0, y: 0, z: 0, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike);
const visible = (mesh: THREE.InstancedMesh) => {
  const m = new THREE.Matrix4(), s = new THREE.Vector3(); let n = 0;
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); s.setFromMatrixScale(m); if (s.x > 1e-3) n++; }
  return n;
};

describe('Dynamic', () => {
  it('no máximo 20 draw calls para todos os objetos que mudam', () => {
    const d = new Dynamic(mkGame(), () => [0.3, 0.3, 0.3], tex); d.update(1 / 60);
    expect(d.drawCalls()).toBeLessThanOrEqual(20);
  });
  it('cada armário, recipiente e barricada tem sua instância visível', () => {
    const g = mkGame(), d = new Dynamic(g, () => [0.3, 0.3, 0.3], tex); d.update(1 / 60);
    const gavetas = g.map.containers.filter((c) => c.kind === 'gaveta').length;
    expect(visible(d.lockers.parts.body.mesh)).toBe(g.map.lockers.length);
    expect(visible(d.containers.parts.drawerBody.mesh) + visible(d.containers.parts.cabinetBody.mesh)).toBe(g.map.containers.length);
    expect(visible(d.containers.parts.drawer.mesh)).toBe(gavetas);
    expect(visible(d.pallets.parts.boards.mesh)).toBe(g.map.pallets.length);
    expect(g.map.lockers.length).toBe(44); expect(g.map.containers.length).toBe(43); expect(g.map.pallets.length).toBe(10);
  });
  it('dispose libera geometrias e materiais', () => {
    const gs = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'), ms = vi.spyOn(THREE.Material.prototype, 'dispose');
    const d = new Dynamic(mkGame(), () => [0.3, 0.3, 0.3], tex); d.dispose();
    expect(gs.mock.calls.length).toBeGreaterThanOrEqual(12); expect(ms.mock.calls.length).toBeGreaterThanOrEqual(6);
    gs.mockRestore(); ms.mockRestore();
  });
});

describe('Dynamic: variação fixa', () => {
  it('a mesma escola sempre tem os mesmos amassados e ferrugem', () => {
    const a = new Dynamic(mkGame(), () => [0.3, 0.3, 0.3], tex), b = new Dynamic(mkGame(), () => [0.3, 0.3, 0.3], tex);
    a.update(1 / 60); b.update(1 / 60);
    const ma = new THREE.Matrix4(), mb = new THREE.Matrix4();
    for (let i = 0; i < 10; i++) { a.lockers.parts.door.mesh.getMatrixAt(i, ma); b.lockers.parts.door.mesh.getMatrixAt(i, mb); expect(ma.equals(mb)).toBe(true); }
    const la = a.lockers.parts.body.mesh.geometry.getAttribute('ibaked'), lb = b.lockers.parts.body.mesh.geometry.getAttribute('ibaked');
    const vals = new Set<string>(); for (let i = 0; i < 10; i++) { expect(la.getX(i)).toBe(lb.getX(i)); vals.add(la.getX(i).toFixed(3)); }
    expect(vals.size).toBeGreaterThan(3); // rust/wear varies from locker to locker
  });
});
