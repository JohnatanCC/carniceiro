import { describe, it, expect } from 'vitest';
import { FASES, GOLPES, MORTE_SECS, MORTE_PULAR, MORTE_ALCANCE, FIM_SIMPLES, faseEm, maoEm, golpesEntre, foiOCarniceiro, podePular } from './morte';
import { MAOS_MORTE } from './ossos';

describe('cinemática de morte', () => {
  it('as fases cobrem 0 a 6,0 s sem buracos', () => {
    expect(MORTE_SECS).toBe(6); expect(FIM_SIMPLES).toBe(2.3);
    expect(FASES[0].de).toBe(0); expect(FASES[FASES.length - 1].ate).toBe(MORTE_SECS);
    for (let i = 1; i < FASES.length; i++) expect(FASES[i].de).toBe(FASES[i - 1].ate);
    expect(FASES.map((f) => f.fase)).toEqual(['grito', 'queda', 'maos', 'golpes', 'fim']);
    expect(faseEm(0)).toBe('grito'); expect(faseEm(0.9)).toBe('queda'); expect(faseEm(2)).toBe('maos'); expect(faseEm(4)).toBe('golpes'); expect(faseEm(5.4)).toBe('fim'); expect(faseEm(99)).toBe('fim'); expect(faseEm(-1)).toBe('grito');
  });
  it('cerca de 14 golpes, todos entre 2,4 e 5,4, com intervalos que encolhem; o último em 5,4 com as 6 mãos', () => {
    const antes = GOLPES.filter((g) => g.t < 5.4), fim = GOLPES.filter((g) => g.t === 5.4);
    expect(antes.length).toBeGreaterThanOrEqual(12); expect(antes.length).toBeLessThanOrEqual(16);
    for (const g of GOLPES) { expect(g.t).toBeGreaterThanOrEqual(2.4); expect(g.t).toBeLessThanOrEqual(5.4); expect(g.mao).toBeGreaterThanOrEqual(0); expect(g.mao).toBeLessThan(MAOS_MORTE); }
    for (let i = 2; i < antes.length; i++) expect(antes[i].t - antes[i - 1].t).toBeLessThanOrEqual(antes[i - 1].t - antes[i - 2].t + 1e-9);
    expect(antes[antes.length - 1].t - antes[antes.length - 2].t).toBeLessThan((antes[1].t - antes[0].t) * 0.6);
    expect(fim.map((g) => g.mao).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    for (let i = 1; i < GOLPES.length; i++) expect(GOLPES[i].t).toBeGreaterThanOrEqual(GOLPES[i - 1].t);
  });
  it('toda mão golpeia ao menos duas vezes antes do final', () => {
    for (let m = 0; m < MAOS_MORTE; m++) expect(GOLPES.filter((g) => g.mao === m && g.t < 5.4).length, `mão ${m}`).toBeGreaterThanOrEqual(2);
  });
  it('antes de 1,6 s as mãos estão escondidas; em 2,4 s todas subiram', () => {
    for (let m = 0; m < MAOS_MORTE; m++) {
      expect(maoEm(m, 0).subida).toBe(0); expect(maoEm(m, 1.6).subida).toBe(0); expect(maoEm(m, 2.4).subida).toBe(1); expect(maoEm(m, 5.9).subida).toBe(1);
      let prev = 0; for (let t = 1.5; t < 2.5; t += 0.01) { const s = maoEm(m, t).subida; expect(s).toBeGreaterThanOrEqual(prev - 1e-9); prev = s; }
    }
    expect(maoEm(0, 1.8).subida).toBeGreaterThan(maoEm(5, 1.8).subida);   // sobem uma depois da outra
  });
  it('o golpe de cada mão chega a 1 no impacto e descansa entre golpes', () => {
    for (const g of GOLPES) expect(maoEm(g.mao, g.t).golpe).toBeCloseTo(1, 5);
    for (let m = 0; m < MAOS_MORTE; m++) { expect(maoEm(m, 2.0).golpe).toBe(0); for (let t = 0; t < 6; t += 0.013) { const v = maoEm(m, t).golpe; expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
    expect(maoEm(0, NaN)).toEqual({ subida: 0, golpe: 0 }); expect(maoEm(99, 3)).toEqual({ subida: 0, golpe: 0 });
  });
  it('golpesEntre não perde nem repete golpe com dt irregular', () => {
    let s = 7, n = 0, t = 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    while (t < 7) { const t1 = t + rnd() * 0.12; n += golpesEntre(t, t1).length; t = t1; }
    expect(n).toBe(GOLPES.length);
    expect(golpesEntre(3, 3)).toEqual([]); expect(golpesEntre(5.39, 5.41).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('foiOCarniceiro: perto sim; longe não; no armário não; sem origem não', () => {
    const m = { x: 10, z: 10, state: 'recover' as const };
    expect(foiOCarniceiro({ x: 10.5, z: 11 }, m)).toBe(true);
    expect(foiOCarniceiro({ x: 10, z: 10 + MORTE_ALCANCE + 0.1 }, m)).toBe(false);
    expect(foiOCarniceiro({ x: 10, z: 10 }, { ...m, state: 'inLocker' })).toBe(false);
    expect(foiOCarniceiro(undefined, m)).toBe(false);
    expect(foiOCarniceiro({ x: NaN, z: 10 }, m)).toBe(false);
  });
  it('podePular só depois de 0,9 s', () => {
    expect(MORTE_PULAR).toBe(0.9); expect(podePular(0)).toBe(false); expect(podePular(0.89)).toBe(false); expect(podePular(0.9)).toBe(true); expect(podePular(3)).toBe(true);
  });
  it('pausado não pula: clicar no menu de pausa não encerra a cena', () => {
    expect(podePular(3, true)).toBe(false); expect(podePular(3, false)).toBe(true);
  });
});
