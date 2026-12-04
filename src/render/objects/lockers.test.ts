import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { W, FLOOR, idx, type Locker } from '../../sim/map';
import type { GameLike } from './anim';
import { LockersView } from './lockers';

const mkGame = (): GameLike => {
  const n = W * W, cells = [new Uint8Array(n), new Uint8Array(n)];
  cells[0][idx(5, 5)] = FLOOR; cells[0][idx(5, 6)] = FLOOR;
  const lockers: Locker[] = [{ id: 0, level: 0, cx: 5, cz: 5, dx: 0, dz: 1, locked: false, lockUsed: false }, { id: 1, level: 1, cx: 9, cz: 9, dx: 1, dz: 0, locked: false, lockUsed: false }];
  return { map: { cells, block: [new Uint8Array(n), new Uint8Array(n)], zoneOf: [new Int16Array(n), new Int16Array(n)], lockers, containers: [], pallets: [], zones: [], props: [] }, monster: { x: 20, y: 0, z: 20, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
};
const mats = { metal: new THREE.MeshBasicMaterial(), lock: new THREE.MeshBasicMaterial(), fog: new THREE.MeshBasicMaterial() };
const seeded = () => { let s = 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const mk = (g = mkGame()) => new LockersView(g, () => [0.3, 0.3, 0.3], mats, seeded());
const scaleOf = (mesh: THREE.InstancedMesh, i: number) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixScale(m).x; };
const posOf = (mesh: THREE.InstancedMesh, i: number) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };

describe('armários do Carniceiro', () => {
  it('lockerBurst abre a porta e ela volta a fechar', () => {
    const v = mk(); v.onEvent({ type: 'lockerBurst', id: 0 });
    let max = 0; for (let i = 0; i < 10; i++) { v.update(1 / 60); max = Math.max(max, v.doorAngle(0)); }
    expect(max).toBeGreaterThan(1.7);
    for (let i = 0; i < 300; i++) v.update(1 / 60);
    expect(v.doorAngle(0)).toBeLessThan(0.02);
  });
  it('a porta aberta abre para fora (lado da frente)', () => {
    const v = mk(); v.onEvent({ type: 'lockerBurst', id: 0 });
    for (let i = 0; i < 8; i++) v.update(1 / 60);
    const m = new THREE.Matrix4(); v.parts.door.mesh.getMatrixAt(0, m);
    const tip = new THREE.Vector3(0.9, 1, 0).applyMatrix4(m); // the free edge of the door
    expect(tip.z).toBeGreaterThan(5.5 + 0.43 + 0.3); // swung out to the +z front
  });
  it('cadeado aparece trancado e cai no lockBreak', () => {
    const g = mkGame(), v = mk(g); g.map.lockers[0].locked = true; v.update(1 / 60);
    expect(v.lockVisible(0)).toBe(true); expect(v.lockVisible(1)).toBe(false);
    const y0 = posOf(v.parts.lock.mesh, 0).y;
    g.map.lockers[0].locked = false; v.onEvent({ type: 'lockBreak', id: 0 });
    for (let i = 0; i < 12; i++) v.update(1 / 60);
    expect(v.lockVisible(0)).toBe(true); expect(posOf(v.parts.lock.mesh, 0).y).toBeLessThan(y0);
    for (let i = 0; i < 180; i++) v.update(1 / 60);
    expect(v.lockVisible(0)).toBe(false); expect(scaleOf(v.parts.lock.mesh, 0)).toBe(0);
  });
  it('lockerShake e lockStruggle mexem a porta e não deixam NaN', () => {
    const v = mk(); v.onEvent({ type: 'lockerShake', id: 0 });
    let max = 0; for (let i = 0; i < 30; i++) { v.update(1 / 60); max = Math.max(max, v.doorAngle(0)); }
    expect(max).toBeGreaterThan(0.03);
    v.onEvent({ type: 'lockStruggle', id: 1 });
    for (let i = 0; i < 50; i++) { v.update(0.1); expect(Number.isFinite(v.doorAngle(1))).toBe(true); }
    expect(v.doorAngle(0)).toBeLessThan(0.02); expect(v.doorAngle(1)).toBeLessThan(0.02);
    expect(Number.isFinite(posOf(v.parts.body.mesh, 1).x)).toBe(true);
  });
  it('névoa aparece com fog e some sem', () => {
    const g = mkGame(), v = mk(g); Object.assign(g.monster, { fog: true, lockerId: 0 });
    for (let i = 0; i < 60; i++) v.update(1 / 60, new THREE.PerspectiveCamera());
    const n = v.parts.fog.mesh.count; let big = 0;
    for (let i = 0; i < n; i++) big = Math.max(big, scaleOf(v.parts.fog.mesh, i));
    expect(big).toBeGreaterThan(0.2);
    g.monster.fog = false;
    for (let i = 0; i < 120; i++) v.update(1 / 60);
    for (let i = 0; i < n; i++) expect(scaleOf(v.parts.fog.mesh, i)).toBe(0);
  });
});

describe('armários: revisão', () => {
  it('cadeado acompanha o puxador enquanto luta com a tranca', () => {
    const g = mkGame(), v = mk(g); g.map.lockers[0].locked = true; v.onEvent({ type: 'lockStruggle', id: 0 });
    let worst = 0;
    for (let i = 0; i < 120; i++) {
      v.update(1 / 60);
      const d = new THREE.Matrix4(); v.parts.door.mesh.getMatrixAt(0, d); const handle = new THREE.Vector3(0.8, 1, 0.03).applyMatrix4(d);
      const lock = posOf(v.parts.lock.mesh, 0);
      worst = Math.max(worst, Math.hypot(handle.x - lock.x, handle.z - lock.z));
    }
    expect(worst).toBeLessThan(0.06);
  });
  it('cadeado quebrado fica deitado sobre o chão, não dentro dele', () => {
    for (const dt of [1 / 60, 1 / 30, 0.1]) {
      const g = mkGame(), v = mk(g); g.map.lockers[0].locked = true; v.update(dt);
      g.map.lockers[0].locked = false; v.onEvent({ type: 'lockBreak', id: 0 });
      for (let t = 0; t < 1.2; t += dt) v.update(dt);
      expect(v.lockVisible(0)).toBe(true);
      const m = new THREE.Matrix4(); v.parts.lock.mesh.getMatrixAt(0, m); const geo = v.parts.lock.mesh.geometry; geo.computeBoundingBox();
      const b = geo.boundingBox!.clone().applyMatrix4(m);
      expect(b.min.y, `dt ${dt}`).toBeGreaterThanOrEqual(-0.01); expect(b.min.y).toBeLessThan(0.05);
    }
  });
});

describe('armários: polimento', () => {
  it('trancar enquanto o cadeado velho cai mostra o novo (vitrine)', () => {
    const g = mkGame(), v = mk(g); g.map.lockers[0].locked = true; v.update(1 / 60);
    g.map.lockers[0].locked = false; v.onEvent({ type: 'lockBreak', id: 0 }); v.update(1 / 60);
    g.map.lockers[0].locked = true;
    for (let i = 0; i < 200; i++) v.update(1 / 60);
    expect(v.lockVisible(0)).toBe(true); expect(scaleOf(v.parts.lock.mesh, 0)).toBeGreaterThan(0.5);
  });
});
