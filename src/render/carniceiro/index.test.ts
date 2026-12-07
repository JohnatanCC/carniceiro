import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import type { MState } from '../../sim/monster';
import type { Textures } from '../textures';
import { MonsterView } from './index';
import { type MonsterLike } from './choreo';
import { CORPOS } from './ossos';

const map = { lockers: [{ id: 0, level: 0, cx: 5, cz: 5, dx: 0, dz: 1, locked: false, lockUsed: false }] };
const mk = (state: MState, extra: Partial<MonsterLike> = {}): MonsterLike => ({ x: 5.5, y: 0, z: 8, yaw: 0, state, t: 0, chasing: false, lockerId: 0, ...extra });
const tex = { smoke: new THREE.Texture() } as Textures;
const cam = new THREE.PerspectiveCamera();
const seeded = () => { let s = 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const view = () => new MonsterView(tex, map, seeded());
const tailBox = (v: MonsterView) => { v.cauda.mesh.geometry.computeBoundingBox(); return v.cauda.mesh.geometry.boundingBox!; };
const P = (v: MonsterView, n: string) => v.rig.bonePos(n, new THREE.Vector3());

describe('MonsterView', () => {
  it('o monstro inteiro em no máximo 6 draw calls', () => {
    const v = view();
    for (let i = 0; i < 120; i++) v.update(1 / 60, mk('chase', { chasing: true }), cam);
    expect(v.drawCalls()).toBeGreaterThanOrEqual(3); expect(v.drawCalls()).toBeLessThanOrEqual(6);
  });
  it('o grupo que a cena recebe fica parado; quem anda é o de dentro', () => {
    const v = view(); v.update(1 / 60, mk('patrol'), cam);
    expect(v.group.position.toArray()).toEqual([0, 0, 0]);
    expect(v.inner.position.x).toBeCloseTo(5.5); expect(v.inner.position.z).toBeCloseTo(8);
    expect(P(v, 'cabeca_topo').x).toBeCloseTo(5.5, 0); expect(P(v, 'cabeca_topo').z).toBeCloseTo(8, 0);
  });
  it('a frente do modelo aponta para onde ele olha (yaw 0 = +z)', () => {
    const v = view(); for (let i = 0; i < 60; i++) v.update(1 / 60, mk('chase', { chasing: true }), cam);
    expect(P(v, 'cabeca_topo').z).toBeGreaterThan(8.2);
  });
  it('dentro do armário fica invisível; saindo, fica espremido no lugar do armário', () => {
    const v = view();
    v.update(1 / 60, mk('inLocker'), cam);
    expect(v.group.visible).toBe(false); expect(v.drawCalls()).toBe(0);
    v.update(1 / 60, mk('exitLocker'), cam);
    expect(v.group.visible).toBe(true);
    expect(v.inner.position.x).toBeCloseTo(5.5); expect(v.inner.position.z).toBeCloseTo(5.5);
    expect(v.inner.scale.x).toBeLessThan(0.7);
  });
  it('lockerBurst faz escorrer em ~0,3 s e todos gritam', () => {
    const v = view();
    v.update(1 / 60, mk('patrol'), cam);
    v.onEvent({ type: 'lockerBurst', id: 0 });
    v.update(1 / 60, mk('patrol'), cam);
    expect(v.inner.scale.y).toBeGreaterThan(1.3);
    for (let i = 0; i < 14; i++) v.update(1 / 60, mk('patrol'), cam);
    for (const c of CORPOS) expect(v.rig.jawOpen[c]).toBeGreaterThan(0.5);
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(v.inner.scale.y).toBeCloseTo(1, 2); expect(v.inner.scale.x).toBeCloseTo(1, 2);
  });
  it('chaseStart faz pelo menos um rosto gritar', () => {
    const v = view(); v.update(1 / 60, mk('patrol'), cam); v.onEvent({ type: 'chaseStart' });
    for (let i = 0; i < 4; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(CORPOS.filter((c) => v.rig.jawOpen[c] > 0.5).length).toBeGreaterThanOrEqual(1);
  });
  it('estado muda sem evento: nada fica preso', () => {
    const v = view();
    v.update(1 / 60, mk('exitLocker'), cam);
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(v.group.visible).toBe(true); expect(v.inner.scale.x).toBeCloseTo(1, 2); expect(v.inner.position.z).toBeCloseTo(8);
  });
  it('no teto fica pendurado perto do forro, de cabeça para baixo, com a cauda junto', () => {
    const v = view();
    for (let i = 0; i < 20; i++) v.update(1 / 60, mk('ceiling'), cam);
    expect(v.inner.position.y).toBeGreaterThan(3); expect(v.inner.scale.y).toBeLessThan(0);
    expect(P(v, 'cabeca_topo').y).toBeLessThan(2);
    const b = tailBox(v).clone().applyMatrix4(v.cauda.mesh.matrixWorld);
    expect(b.min.y).toBeGreaterThan(1.2); expect(b.max.x - b.min.x).toBeLessThan(2.2);
  });
  it('caindo do teto, desvira', () => {
    const v = view();
    for (let i = 0; i < 20; i++) v.update(1 / 60, mk('ceiling'), cam);
    for (let i = 0; i < 60; i++) v.update(1 / 60, mk('dropping'), cam);
    expect(v.inner.scale.y).toBeCloseTo(1); expect(v.inner.position.y).toBeCloseTo(0);
  });
  it('na morte ignora o teto e o armário, fica na frente da câmera e todos gritam', () => {
    const v = view();
    for (let i = 0; i < 5; i++) v.update(1 / 60, mk('ceiling'), cam);
    cam.position.set(0, 1.6, 0); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    v.onEvent({ type: 'death' });
    v.update(1 / 60, mk('dropping'), cam, true);
    expect(Math.hypot(v.inner.position.x, v.inner.position.z)).toBeLessThan(2.3);
    expect(v.inner.position.z).toBeLessThan(0); expect(v.inner.scale.y).toBeCloseTo(1);
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('dropping'), cam, true);
    expect(v.rig.jawOpen.topo).toBeGreaterThan(0.8);
    const w = view(); w.update(1 / 60, mk('inLocker'), cam, true);
    expect(w.group.visible).toBe(true);
  });
  it('dt 0 e dt 0,1 não quebram', () => {
    const v = view();
    v.update(0, mk('chase'), cam);
    for (let i = 0; i < 50; i++) v.update(0.1, mk('stunned'), cam);
    expect(v.inner.position.toArray().every(Number.isFinite)).toBe(true);
    expect(P(v, 'mao_esq_1').toArray().every(Number.isFinite)).toBe(true);
    expect(Array.from(v.cauda.mesh.geometry.attributes.position.array as Float32Array).every(Number.isFinite)).toBe(true);
  });
  it('dispose libera geometrias e materiais', () => {
    const v = view();
    const g = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'), m = vi.spyOn(THREE.Material.prototype, 'dispose');
    v.dispose();
    expect(g.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(m.mock.calls.length).toBeGreaterThanOrEqual(4);
    g.mockRestore(); m.mockRestore();
  });
  it('em patrulha a cabeça fica entre 1,6 m e o teto', () => {
    const v = view(); for (let i = 0; i < 120; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(P(v, 'cabeca_topo').y + 0.24).toBeLessThan(3.0); expect(P(v, 'cabeca_topo').y).toBeGreaterThan(1.6);
  });
  it('é alto longe das portas: ombros do topo acima de 2,05 m em patrulha e de 1,9 m perseguindo, sob o teto (3,2 m)', () => {
    const a = view(); for (let i = 0; i < 180; i++) a.update(1 / 60, mk('patrol'), cam);
    expect(P(a, 'ombro_topo_1').y).toBeGreaterThan(2.05); expect(P(a, 'cabeca_topo').y + 0.24).toBeLessThan(2.9);
    const b = view(), m = mk('chase', { chasing: true }); for (let i = 0; i < 240; i++) { m.z += 0.05; b.update(1 / 60, m, cam); }
    expect(P(b, 'ombro_topo_1').y).toBeGreaterThan(1.9); expect(P(b, 'mao_topo_1').y).toBeLessThan(3.1);
  });
  it('abaixa-se para passar sob a verga das portas (2,3 m), andando ou perseguindo, e volta a se erguer', () => {
    const portas = { ...map, doorways: [{ level: 0, cx: 5, cz: 20 }] };
    for (const [state, step] of [['patrol', 1.6 / 60], ['chase', 5 / 60]] as [MState, number][]) {
      const v = new MonsterView(tex, portas, seeded()), m = mk(state, { chasing: state === 'chase', z: 8 });
      let sob = 0, depois = 0;
      for (let i = 0; m.z < 27; i++) {
        m.z += step; v.update(1 / 60, m, cam);
        const h = P(v, 'cabeca_topo');
        if (Math.abs(h.z - 20.5) < 0.5) { sob++; expect(h.y + 0.24, `${state} z ${m.z.toFixed(2)}`).toBeLessThan(2.3); }
        if (m.z > 26) depois = Math.max(depois, P(v, 'ombro_topo_1').y);
      }
      expect(sob).toBeGreaterThan(3); expect(depois, state).toBeGreaterThan(1.9);
    }
  });
  it('porta de outro andar não o faz abaixar', () => {
    const v = new MonsterView(tex, { ...map, doorways: [{ level: 1, cx: 5, cz: 8 }] }, seeded());
    for (let i = 0; i < 180; i++) v.update(1 / 60, mk('patrol'), cam);
    expect(P(v, 'ombro_topo_1').y).toBeGreaterThan(2.05);
  });
});

describe('MonsterView: fluidez', () => {
  it('vira com suavidade: o corpo não gira de uma vez', () => {
    const v = view();
    for (let i = 0; i < 30; i++) v.update(1 / 60, mk('patrol', { yaw: 0 }), cam);
    v.update(1 / 60, mk('patrol', { yaw: Math.PI * 0.9 }), cam);
    expect(Math.abs(v.inner.rotation.y)).toBeLessThan(0.3);
    for (let i = 0; i < 90; i++) v.update(1 / 60, mk('patrol', { yaw: Math.PI * 0.9 }), cam);
    expect(v.inner.rotation.y).toBeCloseTo(Math.PI * 0.9, 1);
  });
  it('rastejando, as mãos acompanham a distância: parado quase não rasteja', () => {
    const travel = (speed: number) => {
      const v = view(); let x = 5.5, total = 0, prev: THREE.Vector3 | null = null;
      for (let i = 0; i < 180; i++) {
        x += speed / 60; v.update(1 / 60, mk('chase', { chasing: true, x, yaw: Math.PI / 2 }), cam);
        const cur = P(v, 'mao_esq_1').sub(v.inner.position); if (prev && i > 60) total += cur.distanceTo(prev); prev = cur;
      }
      return total;
    };
    expect(travel(0)).toBeLessThan(travel(4.4) * 0.5);
  });
  it('trocar de estado andando não faz o tronco saltar', () => {
    for (const [a, b] of [['patrol', 'chase'], ['chase', 'recover'], ['patrol', 'stunned']] as [MState, MState][]) {
      const v = view(), bone = v.rig.bone('tronco_topo')!; let x = 5.5;
      for (let i = 0; i < 90; i++) { x += 2.5 / 60; v.update(1 / 60, mk(a, { chasing: a === 'chase', x, yaw: Math.PI / 2 }), cam); }
      const prev = bone.quaternion.clone(); let worst = 0;
      for (let i = 0; i < 30; i++) { x += 2.5 / 60; v.update(1 / 60, mk(b, { chasing: b === 'chase', x, yaw: Math.PI / 2 }), cam); worst = Math.max(worst, bone.quaternion.angleTo(prev)); prev.copy(bone.quaternion); }
      expect(worst, `${a} → ${b}`).toBeLessThan(0.08);
    }
  });
  it('a cauda segue o caminho andado', () => {
    const v = view(); let x = 5.5;
    for (let i = 0; i < 180; i++) { x += 3 / 60; v.update(1 / 60, mk('chase', { chasing: true, x, yaw: Math.PI / 2 }), cam); }
    const b = tailBox(v);
    expect(b.max.x).toBeGreaterThan(x - 0.6); expect(b.min.x).toBeLessThan(x - 2); expect(b.min.x).toBeGreaterThan(x - 4.5);
  });
  it('teleporte não estica a cauda', () => {
    const v = view(); let x = 5.5;
    for (let i = 0; i < 120; i++) { x += 3 / 60; v.update(1 / 60, mk('chase', { chasing: true, x }), cam); }
    v.update(1 / 60, mk('chase', { chasing: true, x: x + 20, z: 30 }), cam);
    const b = tailBox(v);
    expect(b.max.x - b.min.x).toBeLessThan(4.5); expect(b.max.z - b.min.z).toBeLessThan(4.5); expect(b.min.x).toBeGreaterThan(x + 15);
  });
  it('sair do armário não deixa a cauda esticada até onde ele entrou', () => {
    const v = view(); let x = 12;
    for (let i = 0; i < 60; i++) { x += 0.8 / 60; v.update(1 / 60, mk('toLocker', { x, z: 5.5 }), cam); }
    v.update(1 / 60, mk('inLocker'), cam); v.update(1 / 60, mk('exitLocker'), cam);
    for (let i = 0; i < 10; i++) v.update(1 / 60, mk('patrol', { x: 5.5, z: 6.2 }), cam);
    expect(tailBox(v).max.x).toBeLessThan(7.5);
  });
  it('em curva o tronco inclina para dentro', () => {
    const side = (dir: number) => {
      const v = view(); let yaw = 0, x = 5.5, z = 8;
      for (let i = 0; i < 90; i++) { yaw += dir * 1.5 / 60; x += Math.sin(yaw) * 3 / 60; z += Math.cos(yaw) * 3 / 60; v.update(1 / 60, mk('chase', { chasing: true, x, z, yaw }), cam); }
      const h = P(v, 'cabeca_topo'), y = v.inner.rotation.y;   // + = o lado para onde o yaw cresce
      return (h.x - v.inner.position.x) * Math.cos(y) - (h.z - v.inner.position.z) * Math.sin(y);
    };
    expect(side(1)).toBeGreaterThan(0.03); expect(side(-1)).toBeLessThan(-0.03);
  });
  it('na morte as mãos da morte sobem e golpeiam; fora dela ficam dentro da gosma', () => {
    const v = view(), m = mk('recover'); cam.position.set(5.5, 1.6, 9.5); cam.updateMatrixWorld();
    for (let i = 0; i < 30; i++) v.update(1 / 60, m, cam);
    expect(P(v, 'morte_mao_1').y).toBeLessThan(0.75); expect(v.deathT).toBe(0); expect(v.golpesAgora).toEqual([]);
    let golpes = 0;
    for (let i = 0; i < 144; i++) { v.update(1 / 60, m, cam, true); golpes += v.golpesAgora.length; }
    expect(v.deathT).toBeCloseTo(2.4, 5); expect(golpes).toBe(0);
    for (let j = 1; j <= 6; j++) { expect(v.rig.bone(`morte_${j}`)!.scale.x, `mão ${j}`).toBeCloseTo(1, 2); expect(P(v, `morte_mao_${j}`).y - v.inner.position.y, `mão ${j}`).toBeGreaterThan(1); }
    for (let i = 0; i < 200; i++) { v.update(1 / 60, m, cam, true); golpes += v.golpesAgora.length; }
    expect(golpes).toBeGreaterThanOrEqual(18);     // todos os golpes da cena, cada um num quadro só
    cam.position.set(0, 0, 0); cam.updateMatrixWorld();
  });
  it('na morte ele fica onde apareceu, mesmo com a câmera caindo', () => {
    const v = view(), m = mk('recover'); cam.position.set(5.5, 1.6, 9.5); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    for (let i = 0; i < 60; i++) v.update(1 / 60, m, cam, true);
    const at = v.inner.position.clone(); expect(at.y).toBeCloseTo(m.y, 5); expect(Math.hypot(at.x - 5.5, at.z - 9.5)).toBeLessThan(1.3);
    cam.position.set(5.5, 0.25, 9.9); cam.rotation.set(1, 0, 0); cam.updateMatrixWorld();
    for (let i = 0; i < 60; i++) v.update(1 / 60, m, cam, true);
    expect(v.inner.position.distanceTo(at)).toBeLessThan(1e-6);
    cam.position.set(0, 0, 0); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
  });
  it('dying com dt 0 não avança; sair da morte zera a cena', () => {
    const v = view(), m = mk('recover');
    for (let i = 0; i < 30; i++) v.update(1 / 60, m, cam, true);
    const t = v.deathT; v.update(0, m, cam, true); v.update(0, m, cam, true);
    expect(v.deathT).toBe(t); expect(v.golpesAgora).toEqual([]);
    v.update(1 / 60, m, cam, false); expect(v.deathT).toBe(0);
  });
});
