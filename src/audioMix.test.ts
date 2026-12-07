import { describe, it, expect } from 'vitest';
import { Vozes, VOZES, VOZ_NIVEL } from './audioMix';

const seeded = (s = 1) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

describe('as vozes dos monstros', () => {
  it('o mesmo grito pedido de novo antes do intervalo não toca; depois, toca', () => {
    const v = new Vozes(seeded());
    expect(v.tocar('retGrito', 10, 4)).not.toBeNull();
    expect(v.tocar('retGrito', 10 + VOZES.retGrito.gap - 0.01, 4)).toBeNull();
    expect(v.tocar('retGrito', 10 + VOZES.retGrito.gap + 0.01, 4)).not.toBeNull();
  });
  it('um grito não segura outro som diferente', () => {
    const v = new Vozes(seeded());
    expect(v.tocar('roar1', 0)).not.toBeNull(); expect(v.tocar('roar2', 0.1)).not.toBeNull(); expect(v.tocar('retGrito', 0.1, 4)).not.toBeNull();
  });
  it('cada vez num tom e num volume um pouco diferentes, dentro dos limites', () => {
    const v = new Vozes(seeded(7)), rates = new Set<number>();
    for (let k = 0; k < 20; k++) {
      const r = v.tocar('roar1', k * 2)!;
      expect(Math.abs(r.rate - 1)).toBeLessThanOrEqual(VOZES.roar1.tom); expect(r.vol).toBeGreaterThanOrEqual(1 - VOZ_NIVEL); expect(r.vol).toBeLessThanOrEqual(1);
      rates.add(Math.round(r.rate * 1000));
    }
    expect(rates.size).toBeGreaterThan(10);
  });
  it('nunca a mesma gravação duas vezes seguidas', () => {
    const v = new Vozes(seeded(3)); let prev = -1;
    for (let k = 0; k < 200; k++) { const r = v.tocar('retPasso', k, 4)!; expect(r.take).not.toBe(prev); expect(r.take).toBeGreaterThanOrEqual(0); expect(r.take).toBeLessThan(4); prev = r.take; }
  });
  it('um som que não é voz toca sempre, igual', () => {
    const v = new Vozes(seeded());
    for (let k = 0; k < 5; k++) expect(v.tocar('hit', 0)).toEqual({ rate: 1, vol: 1, take: -1 });
  });
});
