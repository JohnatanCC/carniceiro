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

describe('MonsterView: fluidez', () => {
  const arms = (v: MonsterView) => Array.from(v.arms.mesh.instanceMatrix.array as Float32Array);
  const jump = (a: number[], b: number[]) => { let m = 0; for (let i = 0; i < a.length; i += 16) for (const k of [12, 13, 14]) m = Math.max(m, Math.abs(a[i + k] - b[i + k])); return m; };
  it('trocar de estado não faz os braços saltarem (sem pulo de pose)', () => {
    // stunned thrashes, breaking smashes down and a chase throws the arms forward: fast strokes on purpose, but continuous (the old snaps were 0.8 m)
    for (const [a, b, lim] of [['patrol', 'stunned', 0.25], ['chase', 'recover', 0.12], ['investigate', 'patrol', 0.12], ['chase', 'breaking', 0.4], ['patrol', 'chase', 0.2]] as [MState, MState, number][]) {
      const v = view(), chasing = a === 'chase';
      for (let i = 0; i < 90; i++) v.update(1 / 60, mk(a, { chasing }), cam);
      let prev = arms(v), worst = 0;
      for (let i = 0; i < 40; i++) { v.update(1 / 60, mk(b, { chasing: b === 'chase' || b === 'breaking' }), cam); const cur = arms(v); worst = Math.max(worst, jump(prev, cur)); prev = cur; }
      expect(worst, `${a} → ${b}`).toBeLessThan(lim);
    }
  });
  it('vira com suavidade: o corpo não gira de uma vez', () => {
    const v = view();
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('patrol', { yaw: 0 }), cam);
    v.update(1 / 60, mk('patrol', { yaw: Math.PI * 0.9 }), cam);
    expect(Math.abs(v.group.rotation.y)).toBeLessThan(0.3);
    for (let i = 0; i < 90; i++) v.update(1 / 60, mk('patrol', { yaw: Math.PI * 0.9 }), cam);
    expect(v.group.rotation.y).toBeCloseTo(Math.PI * 0.9, 1);
  });
  it('rastejando, os braços acompanham a distância: parado quase não rasteja', () => {
    const travel = (speed: number) => {
      // arm motion relative to the body: every instance position minus the body's
      const v = view(); let x = 5.5, total = 0, prev: number[] | null = null;
      const rel = () => { const a = arms(v); for (let i = 0; i < a.length; i += 16) { a[i + 12] -= v.group.position.x; a[i + 14] -= v.group.position.z; } return a; };
      for (let i = 0; i < 180; i++) { x += speed / 60; v.update(1 / 60, mk('chase', { chasing: true, x }), cam); const cur = rel(); if (prev && i > 60) total += jump(prev, cur); prev = cur; }
      return total;
    };
    expect(travel(0)).toBeLessThan(travel(4.4) * 0.5);
  });
});

describe('MonsterView: inclinação (revisão)', () => {
  it('trocar de estado andando não faz a inclinação saltar', () => {
    for (const [a, b] of [['patrol', 'chase'], ['chase', 'recover']] as [MState, MState][]) {
      const v = view(); let x = 5.5;
      for (let i = 0; i < 90; i++) { x += 2.5 / 60; v.update(1 / 60, mk(a, { chasing: a === 'chase', x }), cam); }
      let prev = v.body.uniforms.uLean.value, worst = 0;
      for (let i = 0; i < 30; i++) { x += 2.5 / 60; v.update(1 / 60, mk(b, { chasing: b === 'chase', x }), cam); const l = v.body.uniforms.uLean.value; worst = Math.max(worst, Math.abs(l - prev)); prev = l; }
      expect(worst, `${a} → ${b}`).toBeLessThan(0.06);
    }
  });
});
