import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import type { MState } from '../../sim/monster';
import type { Textures } from '../textures';
import { MonsterView } from './index';
import { poseFor, type MonsterLike } from './choreo';

const map = { lockers: [{ id: 0, level: 0, cx: 5, cz: 5, dx: 0, dz: 1, locked: false, lockUsed: false }] };
const mk = (state: MState, extra: Partial<MonsterLike> = {}): MonsterLike => ({ x: 5.5, y: 0, z: 8, yaw: 0, state, t: 0, chasing: false, lockerId: 0, ...extra });
const tex = { smoke: new THREE.Texture() } as Textures;
const cam = new THREE.PerspectiveCamera();
const seeded = () => { let s = 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const view = () => new MonsterView(tex, map, seeded());
const armInstances = (v: MonsterView) => {
  const m = new THREE.Matrix4(), s = new THREE.Vector3(); let n = 0;
  for (let i = 0; i < v.arms.mesh.count; i++) { v.arms.mesh.getMatrixAt(i, m); s.setFromMatrixScale(m); if (s.x > 0.001) n++; }
  return n;
};

describe('MonsterView', () => {
  it('no máximo 15 draw calls', () => {
    const v = view();
    for (let i = 0; i < 300; i++) v.update(1 / 60, mk('chase', { chasing: true }), cam);
    expect(v.drawCalls()).toBeGreaterThan(3);
    expect(v.drawCalls()).toBeLessThanOrEqual(15);
  });
  it('dentro do armário fica invisível; saindo, só dedos', () => {
    const v = view();
    v.update(1 / 60, mk('inLocker'), cam);
    expect(v.drawCalls()).toBe(0);
    v.update(1 / 60, mk('exitLocker'), cam);
    expect(v.body.mesh.visible).toBe(false);
    expect(v.arms.mesh.visible).toBe(true);
    expect(armInstances(v)).toBe(20);
    expect(v.faces.every((f) => !f.visible)).toBe(true);
  });
  it('lockerBurst faz escorrer em ~0,3 s e gritar', () => {
    const v = view();
    v.update(1 / 60, mk('patrol'), cam);
    v.onEvent({ type: 'lockerBurst', id: 0 });
    v.update(1 / 60, mk('patrol'), cam);
    expect(v.body.uniforms.uStretchY.value).toBeGreaterThan(1.3);
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(v.body.uniforms.uStretchY.value).toBeCloseTo(poseFor('patrol', false).body.stretchY, 1);
    expect(v.faceCtls.some((f) => f.morph.scream > 0.5)).toBe(true);
  });
  it('chaseStart faz pelo menos um rosto gritar', () => {
    const v = view(); v.onEvent({ type: 'chaseStart' });
    for (let i = 0; i < 12; i++) v.update(1 / 60, mk('chase', { chasing: true }), cam);
    expect(v.faceCtls.filter((f) => f.morph.scream > 0.5).length).toBeGreaterThanOrEqual(1);
  });
  it('estado muda sem evento: nada fica preso', () => {
    const v = view();
    v.update(1 / 60, mk('exitLocker'), cam);
    v.update(1 / 60, mk('ceiling'), cam);
    expect(v.body.mesh.visible).toBe(true);
    expect(armInstances(v)).toBeGreaterThan(20);
  });
  it('no teto fica pendurado perto do forro', () => {
    const v = view();
    for (let i = 0; i < 10; i++) v.update(1 / 60, mk('ceiling'), cam);
    expect(v.group.position.y).toBeGreaterThan(3);
  });
  it('close-up na morte ignora o teto e fica na frente da câmera', () => {
    const v = view();
    for (let i = 0; i < 5; i++) v.update(1 / 60, mk('ceiling'), cam);
    cam.position.set(0, 1.6, 0); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    v.update(1 / 60, mk('dropping'), cam, true);
    const d = Math.hypot(v.group.position.x, v.group.position.z);
    expect(d).toBeLessThan(2.3);
    expect(v.group.position.z).toBeLessThan(0);
    expect(v.inner.scale.y).toBeCloseTo(1);
    expect(v.body.mesh.visible).toBe(true);
    for (let i = 0; i < 60; i++) v.update(1 / 60, mk('dropping'), cam, true);
    expect(v.faces[0].morphTargetInfluences![0]).toBeGreaterThan(1);
  });
  it('close-up mesmo se ele estava dentro do armário', () => {
    const v = view();
    v.update(1 / 60, mk('exitLocker'), cam, true);
    expect(v.group.visible).toBe(true);
    expect(v.body.mesh.visible).toBe(true);
  });
  it('dt 0 e dt 0,1 não quebram', () => {
    const v = view();
    v.update(0, mk('chase'), cam);
    for (let i = 0; i < 50; i++) v.update(0.1, mk('stunned'), cam);
    expect(Number.isFinite(v.group.position.x)).toBe(true);
    expect(Number.isFinite(v.body.uniforms.uLean.value)).toBe(true);
  });
  it('dispose libera geometrias e materiais', () => {
    const v = view();
    const g = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'), m = vi.spyOn(THREE.Material.prototype, 'dispose');
    v.dispose();
    expect(g.mock.calls.length).toBeGreaterThanOrEqual(6);
    expect(m.mock.calls.length).toBeGreaterThanOrEqual(4);
    g.mockRestore(); m.mockRestore();
  });
});
