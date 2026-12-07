import { describe, it, expect } from 'vitest';
import { buildMap, W, H, idx } from './map';
import { Nav } from './nav';

describe('nav over stair ramps', () => {
  it('never steps diagonally onto or off a ramp (a body cutting that corner drops off the ramp side)', () => {
    const m = buildMap(3, undefined, { keys: 5, size: 'medio' }), nav = new Nav(m);
    const isRamp = (x: number, z: number) => m.ramp[idx(Math.floor(x), Math.floor(z))] !== 0;
    let checked = 0;
    for (let i = 0; i < W * W; i++) if (m.ramp[i]) for (const [fx, fz, ty] of [[-4, 0, H], [4, 0, H], [0, -4, H], [0, 4, H], [-4, 0, 0], [4, 0, 0], [0, 4, 0], [0, -4, 0]]) {
      const from = { x: (i % W) + 0.5, y: nav.nodeH[2 * W * W + i], z: Math.floor(i / W) + 0.5 };
      const to = { x: from.x + fx, y: ty, z: from.z + fz };
      const p = nav.findPath(from, to);
      if (!p) continue;
      checked++;
      let a = from;
      for (const w of p) {
        if (Math.abs(w.x - a.x) > 0.01 && Math.abs(w.z - a.z) > 0.01 && Math.abs(w.y - a.y) > 0.01) expect(isRamp(a.x, a.z) || isRamp(w.x, w.z)).toBe(false);
        a = w;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
