import { describe, it, expect } from 'vitest';
import { Flicker } from './flicker';

describe('lanterna', () => {
  it('estável longe do Carniceiro; falha quando ele está perto', () => {
    const run = (tension: number) => { let s = 3; const f = new Flicker(() => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }); let min = 1; for (let i = 0; i < 600; i++) min = Math.min(min, f.step(1 / 60, tension)); return min; };
    expect(run(0)).toBeGreaterThan(0.9);
    expect(run(0.9)).toBeLessThan(0.4);
  });
  it('fica entre 0 e 1', () => {
    const f = new Flicker(Math.random);
    for (let i = 0; i < 2000; i++) { const v = f.step(0.016, i % 2 ? 1 : 0.5); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});
