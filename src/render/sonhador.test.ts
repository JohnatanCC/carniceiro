import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import rawDenis from '../assets/modelos/denis.bbmodel?raw';
import rawBianca from '../assets/modelos/bianca.bbmodel?raw';
import rawEmy from '../assets/modelos/emy.bbmodel?raw';
import rawDouglas from '../assets/modelos/douglas.bbmodel?raw';
import { parseBB } from './bbmodel';
import { SonhadorView, SON_OSSOS, sonAnim, animMorte, MORRENDO_SECS, type SAnim, type SonhadorLike } from './sonhador';
import { SON_KINDS, type SonKind } from '../sim/sonhadores';

const RAW: Record<SonKind, string> = { denis: rawDenis, bianca: rawBianca, emy: rawEmy, douglas: rawDouglas };
const mk = (anim: SAnim): SonhadorLike => ({ x: 3, y: 0, z: 4, yaw: 0, anim });
const settle = (quem: SonKind, anim: SAnim, secs = 2, speed = 0) => { const m = mk(anim), v = new SonhadorView(quem); for (let k = 0; k < secs * 60; k++) { m.z += speed / 60; v.update(1 / 60, m); } v.group.updateMatrixWorld(true); return { m, v }; };
const height = (quem: SonKind) => new THREE.Box3().setFromObject(settle(quem, 'parado').v.group, true).max.y;

describe('Os sonhadores: modelos', () => {
  for (const k of SON_KINDS) it(`${k}: o arquivo tem todos os ossos, nenhum grupo girado, e a textura embutida`, () => {
    const model = parseBB(JSON.parse(RAW[k])), names = model.bones.map((b) => b.name);
    for (const n of [...SON_OSSOS, 'arma_apoio']) expect(names, n).toContain(n);
    for (const b of model.bones) expect(b.rotation, b.name).toEqual([0, 0, 0]);
    expect(model.textures[0].source.startsWith('data:image/png;base64,')).toBe(true);
  });
  it('alturas de gente (1,55–1,9 m): Douglas o mais alto, Emy a mais baixa; todos com os pés no chão', () => {
    const h = Object.fromEntries(SON_KINDS.map((k) => [k, height(k)])) as Record<SonKind, number>;
    for (const k of SON_KINDS) { expect(h[k], k).toBeGreaterThan(1.55); expect(h[k], k).toBeLessThan(1.9); }
    for (const k of SON_KINDS) { if (k !== 'douglas') expect(h.douglas).toBeGreaterThan(h[k]); if (k !== 'emy') expect(h.emy).toBeLessThan(h[k]); }
    for (const k of SON_KINDS) { const b = new THREE.Box3().setFromObject(settle(k, 'parado').v.group, true); expect(b.min.y, k).toBeGreaterThan(-0.06); expect(b.min.y, k).toBeLessThan(0.08); }
  });
  it('a espingarda fica à frente, em mãos, entre a cintura e o peito', () => {
    for (const k of SON_KINDS) {
      const { v, m } = settle(k, 'parado'), g = v.bonePos('arma_apoio', new THREE.Vector3());
      expect(g.z - m.z, k).toBeGreaterThan(0.15); expect(g.y, k).toBeGreaterThan(0.7); expect(g.y, k).toBeLessThan(1.4);
    }
  });
});

describe('Os sonhadores: as mãos na arma', () => {
  it('parado, andando e correndo: a mão esquerda segura a telha da espingarda', () => {
    for (const k of SON_KINDS) for (const [anim, sp] of [['parado', 0], ['andando', 2.9], ['correndo', 4.6]] as const) {
      const { v } = settle(k, anim, 2, sp), d = v.bonePos('arma_apoio', new THREE.Vector3()).distanceTo(v.bonePos('mao_esq', new THREE.Vector3()));
      expect(d, `${k} ${anim}`).toBeLessThan(0.2);
    }
  });
});

describe('Os sonhadores: animação', () => {
  const son = (o: object = {}) => ({ life: 'vivo', hide: null, caught: false, held: 0, action: null, ...o });
  const body = (o: object = {}) => ({ moving: false, running: false, sneaking: false, vault: null, ...o });
  it('sonAnim: morto, preso, saltando, mexendo, e o jeito de andar', () => {
    expect(sonAnim(son({ life: 'morto' }), body({ moving: true }))).toBe('caido');
    expect(sonAnim(son({ life: 'fora' }), body())).toBe('caido');
    expect(sonAnim(son({ caught: true }), body())).toBe('preso');
    expect(sonAnim(son({ held: 1.2 }), body({ moving: true }))).toBe('preso');
    expect(sonAnim(son(), body({ vault: {}, running: true }))).toBe('saltando');
    expect(sonAnim(son({ action: { kind: 'search' } }), body())).toBe('mexendo');
    expect(sonAnim(son(), body({ moving: true, sneaking: true }))).toBe('andandoAgachado');
    expect(sonAnim(son(), body({ sneaking: true }))).toBe('agachado');
    expect(sonAnim(son(), body({ moving: true, running: true }))).toBe('correndo');
    expect(sonAnim(son(), body({ moving: true }))).toBe('andando');
    expect(sonAnim(undefined, body())).toBe('parado');
  });
  it('caído: deitado de costas, a cabeça junto ao chão atrás dos pés e o rosto para cima', () => {
    for (const k of SON_KINDS) {
      const { v, m } = settle(k, 'caido', 3), head = v.bonePos('cabeca', new THREE.Vector3()), b = new THREE.Box3().setFromObject(v.group, true);
      expect(head.y, k).toBeLessThan(0.4); expect(b.max.y, k).toBeLessThan(0.6); expect(b.min.y, k).toBeGreaterThan(-0.12);
      expect(head.z - m.z, k).toBeLessThan(0);   // facing +z: the head lies behind
    }
  });
  it('agachado: mais baixo, sem afundar no chão', () => {
    for (const k of SON_KINDS) {
      const b = new THREE.Box3().setFromObject(settle(k, 'agachado').v.group, true);
      expect(b.max.y, k).toBeLessThan(height(k) - 0.25); expect(b.min.y, k).toBeGreaterThan(-0.1);
    }
  });
  it('andando, as pernas vão e voltam; correndo, mais', () => {
    const swing = (anim: SAnim, speed: number) => {
      const m = mk(anim), v = new SonhadorView('denis'); let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 180; k++) { m.z += speed / 60; v.update(1 / 60, m); if (k > 60) { const f = v.bonePos('pe_esq', new THREE.Vector3()).z - m.z; lo = Math.min(lo, f); hi = Math.max(hi, f); } }
      return hi - lo;
    };
    const still = swing('parado', 0), walk = swing('andando', 2.9), run = swing('correndo', 4.6);
    expect(still).toBeLessThan(0.05); expect(walk).toBeGreaterThan(0.3); expect(run).toBeGreaterThan(walk);
  });
});

describe('Os sonhadores: golpe, machucado e morte', () => {
  const V = new THREE.Vector3();
  it('golpeado: o corpo dá um tranco (a cabeça sai do lugar) e pisca em vermelho, e volta em menos de um segundo', () => {
    for (const k of SON_KINDS) {
      const { v, m } = settle(k, 'parado'), h0 = v.bonePos('cabeca', new THREE.Vector3()), mat = (v as unknown as { material: THREE.MeshLambertMaterial }).material;
      v.golpe(1); let most = 0;
      for (let i = 0; i < 12; i++) { v.update(1 / 60, m); most = Math.max(most, v.bonePos('cabeca', V).distanceTo(h0)); if (i === 1) expect(mat.emissive.r, k).toBeGreaterThan(0.3); }
      expect(most, k).toBeGreaterThan(0.08);
      for (let i = 0; i < 60; i++) v.update(1 / 60, m);
      expect(v.bonePos('cabeca', V).distanceTo(h0), k).toBeLessThan(0.03); expect(mat.emissive.r, k).toBeLessThan(0.06);
    }
  });
  it('machucado: curvado (cabeça mais baixa), a mão esquerda solta a arma e vai ao corpo; mancando, o quadril afunda num passo', () => {
    for (const k of SON_KINDS) {
      const ok = settle(k, 'parado').v, hurt = new SonhadorView(k), m = { ...mk('parado'), ferido: true };
      for (let i = 0; i < 120; i++) hurt.update(1 / 60, m);
      expect(hurt.bonePos('cabeca', V).y, k).toBeLessThan(ok.bonePos('cabeca', new THREE.Vector3()).y - 0.03);
      expect(hurt.bonePos('arma_apoio', new THREE.Vector3()).distanceTo(hurt.bonePos('mao_esq', V)), k).toBeGreaterThan(0.2);
    }
    const hip = (ferido: boolean) => { const m = { ...mk('andando'), ferido }, v = new SonhadorView('denis'); let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 240; i++) { m.z += 2.9 / 60; v.update(1 / 60, m); if (i > 120) { const y = v.bonePos('quadril', V).y; lo = Math.min(lo, y); hi = Math.max(hi, y); } } return hi - lo; };
    expect(hip(true)).toBeGreaterThan(hip(false) + 0.02);
  });
  it('morrendo: primeiro de joelhos (mais baixo, ainda em pé no chão), depois deitado', () => {
    expect(animMorte(0)).toBe('morrendo'); expect(animMorte(MORRENDO_SECS + 0.01)).toBe('caido'); expect(animMorte(Infinity)).toBe('caido');
    for (const k of SON_KINDS) {
      const { v, m } = settle(k, 'parado'); let t = 0;
      for (; t < MORRENDO_SECS; t += 1 / 60) v.update(1 / 60, { ...m, anim: animMorte(t) });
      const knees = new THREE.Box3().setFromObject(v.group, true);
      expect(knees.max.y, k).toBeLessThan(height(k) - 0.2); expect(knees.max.y, k).toBeGreaterThan(0.8); expect(knees.min.y, k).toBeGreaterThan(-0.15);
      for (; t < 4; t += 1 / 60) v.update(1 / 60, { ...m, anim: animMorte(t) });
      expect(new THREE.Box3().setFromObject(v.group, true).max.y, k).toBeLessThan(0.6);
    }
  });
});
