import { describe, it, expect } from 'vitest';
import { ps2Size, quantize, BAYER4 } from './ps2';

describe('filtro PS2', () => {
  it('resolução interna de 448 linhas, mantendo a proporção; nunca maior que a tela', () => {
    expect(ps2Size(1920, 1080)).toEqual([796, 448]);
    expect(ps2Size(800, 600)).toEqual([597, 448]);
    expect(ps2Size(640, 360)).toEqual([640, 360]);
  });
  it('cor reduzida a 32 níveis com pontilhado: média do bloco 4×4 preserva o tom', () => {
    for (const v of [0.1, 0.33, 0.5, 0.77]) {
      let sum = 0; const seen = new Set<number>();
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const q = quantize(v, x, y); sum += q; seen.add(Math.round(q * 31)); expect(Math.abs(q * 31 - Math.round(q * 31))).toBeLessThan(1e-9); }
      expect(Math.abs(sum / 16 - v)).toBeLessThan(1 / 31 / 2 + 1e-9);
      expect(seen.size).toBeLessThanOrEqual(2);
    }
    expect(BAYER4.length).toBe(16);
  });
});
