import { describe, it, expect } from 'vitest';
import { wallBands } from './wallBands';
import { wallFinish } from '../sim/finishes';

describe('wallBands', () => {
  it('the green half wall: dado up to 1.2 m, tinted plaster above', () => {
    expect(wallBands(wallFinish('a'), 3)).toEqual([
      { map: 'barrado_a', tint: 0x697b70, y0: 0, y1: 1.2 },
      { map: 'reboco_a', tint: 0xc4bea6, y0: 1.2, y1: 3 },
    ]);
  });
  it('a finish without a dado is one band, untinted', () => {
    expect(wallBands(wallFinish('d'), 3)).toEqual([{ map: 'azulejo_a', tint: 0xffffff, y0: 0, y1: 3 }]);
  });
  it('a box under the dado line takes the dado', () => {
    expect(wallBands(wallFinish('a'), 0.95)).toEqual([{ map: 'barrado_a', tint: 0x697b70, y0: 0, y1: 0.95 }]);
  });
});
