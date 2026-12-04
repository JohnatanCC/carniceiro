import { describe, it, expect } from 'vitest';
import { Spring, springTo, smoothNoise, track, wrapAngle } from './anim';

describe('animação: molas', () => {
  it('amortecimento crítico chega ao alvo sem passar dele', () => {
    const s: Spring = { x: 0, v: 0 };
    let max = 0;
    for (let i = 0; i < 120; i++) { springTo(s, 1, 1 / 60, 120, 1); max = Math.max(max, s.x); }
    expect(s.x).toBeGreaterThan(0.99); expect(max).toBeLessThanOrEqual(1.0001);
  });
  it('mola frouxa passa do alvo e balança de volta (carne, cabeça)', () => {
    const s: Spring = { x: 0, v: 0 };
    let max = 0;
    for (let i = 0; i < 120; i++) { springTo(s, 1, 1 / 60, 120, 0.3); max = Math.max(max, s.x); }
    expect(max).toBeGreaterThan(1.2);
  });
  it('não explode com quadros longos', () => {
    const s: Spring = { x: 0, v: 0 };
    springTo(s, 1, 0.1, 900, 0.8);
    expect(Math.abs(s.x)).toBeLessThan(1.5);
  });
  it('a velocidade começa em zero: sem salto no primeiro quadro', () => {
    const s: Spring = { x: 0, v: 0 }; springTo(s, 1, 1 / 60, 120, 1);
    expect(s.x).toBeLessThan(0.05);
  });
});

describe('animação: ruído e trilhas', () => {
  it('ruído suave é contínuo e fica em [-1, 1]', () => {
    let prev = smoothNoise(0, 3);
    for (let t = 0.01; t < 20; t += 0.01) { const n = smoothNoise(t, 3); expect(Math.abs(n)).toBeLessThanOrEqual(1); expect(Math.abs(n - prev)).toBeLessThan(0.08); prev = n; }
  });
  it('trilha de quadros-chave interpola com suavidade e segura as pontas', () => {
    const k: [number, number][] = [[0, 0], [1, 10], [2, 10]];
    expect(track(k, -1)).toBe(0); expect(track(k, 5)).toBe(10);
    expect(track(k, 0.5)).toBeCloseTo(5); expect(track(k, 0.1)).toBeLessThan(1);
  });
  it('ângulos se embrulham em (-π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI); expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });
});
