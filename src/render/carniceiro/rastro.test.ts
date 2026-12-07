import { describe, it, expect } from 'vitest';
import { Rastro, RASTRO_LEN, RASTRO_JUMP } from './rastro';

const P = () => ({ x: 0, y: 0, z: 0 });
const walk = (r: Rastro, from: number, to: number, step = 0.05, z = 0) => { for (let x = from; x <= to + 1e-9; x += step) r.push(x, 0, z); };

describe('rastro do Carniceiro', () => {
  it('anda 5 m em linha: at(2) fica 2 m atrás, at(0) é a cabeça', () => {
    const r = new Rastro(); walk(r, 0, 5);
    expect(r.at(0, P()).x).toBeCloseTo(5, 5);
    expect(r.at(2, P()).x).toBeCloseTo(3, 2);
    expect(r.at(RASTRO_LEN, P()).x).toBeCloseTo(5 - RASTRO_LEN, 2);
    expect(r.travelled).toBeCloseTo(5, 2);
  });
  it('pedir além do começo devolve o ponto mais antigo', () => {
    const r = new Rastro(); walk(r, 0, 1);
    expect(r.at(3, P()).x).toBeCloseTo(0, 5);
  });
  it('faz a curva: 2 m para leste e 2 m para sul', () => {
    const r = new Rastro(); walk(r, 0, 2); for (let z = 0.05; z <= 2 + 1e-9; z += 0.05) r.push(2, 0, z);
    const p = r.at(3, P());
    expect(p.x).toBeCloseTo(1, 1); expect(p.z).toBeCloseTo(0, 1);
  });
  it('passo maior que o salto (teleporte, armário) reinicia o rastro lá', () => {
    const r = new Rastro(); walk(r, 0, 5);
    r.push(5 + RASTRO_JUMP + 8, 0, 3);
    const p = r.at(3, P());
    expect(p.x).toBeCloseTo(5 + RASTRO_JUMP + 8, 5); expect(p.z).toBeCloseTo(3, 5);
  });
  it('subir de andar de uma vez reinicia', () => {
    const r = new Rastro(); walk(r, 0, 5);
    r.push(5.02, 3.5, 0);
    expect(r.at(2, P())).toEqual({ x: 5.02, y: 3.5, z: 0 });
  });
  it('uma rampa não reinicia: a altura acompanha', () => {
    const r = new Rastro(); for (let k = 0; k <= 100; k++) r.push(k * 0.05, k * 0.02, 0);
    expect(r.at(2, P()).y).toBeGreaterThan(0.9); expect(r.at(2, P()).y).toBeLessThan(2);
  });
  it('sem pontos devolve zeros; valores ruins não entram', () => {
    const r = new Rastro();
    expect(r.at(1, P())).toEqual({ x: 0, y: 0, z: 0 });
    r.push(1, 0, 1); r.push(NaN, 0, 2); r.push(1.1, 0, Infinity);
    const p = r.at(0.5, P());
    expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true); expect(p.x).toBeCloseTo(1, 5);
  });
  it('parado não acumula distância nem pontos', () => {
    const r = new Rastro(); walk(r, 0, 1); const t = r.travelled;
    for (let k = 0; k < 10000; k++) r.push(1, 0, 0);
    expect(r.travelled).toBeCloseTo(t, 6); expect(r.size).toBeLessThan(60);
  });
  it('a memória não cresce: 10 000 passos guardam no máximo 200 pontos', () => {
    const r = new Rastro(); walk(r, 0, 500);
    expect(r.size).toBeLessThanOrEqual(200);
    expect(r.at(RASTRO_LEN, P()).x).toBeCloseTo(500 - RASTRO_LEN, 1);
  });
  it('reset esquece tudo', () => {
    const r = new Rastro(); walk(r, 0, 3); r.reset();
    expect(r.size).toBe(0); expect(r.travelled).toBe(0);
  });
});
