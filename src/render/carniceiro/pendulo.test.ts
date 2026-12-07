import { describe, it, expect } from 'vitest';
import { novoPendulo, stepPendulo, type Pendulo } from './pendulo';
import type { V3 } from '../bbmodel';

const DOWN: V3 = [0, -1, 0], STILL: V3 = [0, 0, 0];
const run = (p: Pendulo, down: V3, accel: V3, secs: number, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) stepPendulo(p, down, accel, dt); };
const all = (p: Pendulo) => [p.ax.x, p.az.x, p.bx.x, p.bz.x, p.ax.v, p.az.v, p.bx.v, p.bz.v];

describe('pêndulo de cabelo e tiras', () => {
  it('em pé e parado, descansa em zero', () => {
    const p = novoPendulo(); run(p, DOWN, STILL, 3);
    for (const v of all(p)) expect(Math.abs(v)).toBeLessThan(1e-6);
  });
  it('no teto vira para o outro lado, para o lado que a gravidade puxar', () => {
    const a = novoPendulo(), b = novoPendulo();
    run(a, [0, 1, 0.2], STILL, 4); run(b, [0, 1, -0.2], STILL, 4);
    expect(Math.abs(a.ax.x)).toBeGreaterThan(2); expect(Math.abs(b.ax.x)).toBeGreaterThan(2);
    expect(Math.sign(a.ax.x)).toBe(-Math.sign(b.ax.x));
  });
  it('de lado, pende para o lado', () => {
    const p = novoPendulo(); run(p, [1, 0, 0], STILL, 4);
    expect(p.az.x).toBeGreaterThan(1.2); expect(Math.abs(p.ax.x)).toBeLessThan(0.1);
  });
  it('arrancada para a frente (−z) joga a mecha para trás, e ela volta', () => {
    const p = novoPendulo(); run(p, DOWN, [0, 0, -8], 0.4);
    expect(p.ax.x).toBeLessThan(-0.2);                       // −ax swings the strand toward +z (see pendulo.ts)
    run(p, DOWN, STILL, 4);
    expect(Math.abs(p.ax.x)).toBeLessThan(0.02); expect(Math.abs(p.bx.x)).toBeLessThan(0.02);
  });
  it('a ponta atrasa em relação à raiz', () => {
    const p = novoPendulo(); run(p, DOWN, [6, 0, 0], 0.1);
    expect(Math.abs(p.az.x)).toBeGreaterThan(0.02);
    expect(Math.abs(p.bz.x)).toBeLessThan(Math.abs(p.az.x));
  });
  it('mais rígido mexe menos', () => {
    const a = novoPendulo(), b = novoPendulo();
    for (let t = 0; t < 0.15; t += 1 / 60) { stepPendulo(a, DOWN, [6, 0, 0], 1 / 60, 1); stepPendulo(b, DOWN, [6, 0, 0], 1 / 60, 0.3); }
    expect(Math.abs(b.az.x)).toBeLessThan(Math.abs(a.az.x));
  });
  it('dt 0, dt 5, entradas ruins e 600 passos de dt aleatório não geram NaN nem passam de 2,6', () => {
    const p = novoPendulo(); let s = 3; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    stepPendulo(p, DOWN, STILL, 0); stepPendulo(p, DOWN, [900, -900, 900], 5); stepPendulo(p, [NaN, 0, 0], [0, Infinity, 0], 0.016); stepPendulo(p, [0, 0, 0], STILL, 0.016);
    for (let k = 0; k < 600; k++) stepPendulo(p, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], [(rnd() - 0.5) * 80, (rnd() - 0.5) * 80, (rnd() - 0.5) * 80], rnd() * 0.3);
    for (const v of all(p)) expect(Number.isFinite(v)).toBe(true);
    for (const v of [p.ax.x, p.az.x, p.bx.x, p.bz.x]) expect(Math.abs(v)).toBeLessThanOrEqual(2.6);
  });
});
