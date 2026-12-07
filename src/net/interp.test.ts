import { describe, it, expect } from 'vitest';
import type { Snap } from '../sim/match';
import { Interp } from './interp';

const snap = (t: number, xs: Record<string, number>): Pick<Snap, 't' | 'players'> => ({
  t,
  players: Object.entries(xs).map(([id, x]) => ({ id, side: 'sonhador' as const, x, y: 0, z: 0, yaw: 0, moving: true, running: false, sneaking: false, vault: null, ack: 0, speedMul: 1, frozen: false, forward: false, prompt: null })),
});

describe('Interp', () => {
  it('samples between the two neighbours, delay seconds back', () => {
    const it = new Interp(0.1);
    it.push(snap(0, { a: 0 }), 0); it.push(snap(0.05, { a: 1 }), 0.05);
    expect(it.sample(0.125).get('a')!.x).toBeCloseTo(0.5);
  });
  it('holds the last position without extrapolating', () => {
    const it = new Interp(0.1);
    it.push(snap(0, { a: 0 }), 0); it.push(snap(0.05, { a: 1 }), 0.05);
    expect(it.sample(5).get('a')!.x).toBe(1);
  });
  it('a burst (snaps arriving at the same moment) never moves a player backwards', () => {
    const it = new Interp(0.1);
    it.push(snap(0, { a: 0 }), 0); it.push(snap(0.05, { a: 1 }), 0.05);
    it.push(snap(0.1, { a: 2 }), 0.3); it.push(snap(0.15, { a: 3 }), 0.3); it.push(snap(0.2, { a: 4 }), 0.3);
    let last = -Infinity;
    for (let now = 0.1; now < 0.6; now += 0.01) {
      const x = it.sample(now).get('a')!.x;
      expect(x).toBeGreaterThanOrEqual(last - 1e-9);
      last = x;
    }
    expect(last).toBe(4);
  });
  it('a player missing from the latest snap is gone from the sample', () => {
    const it = new Interp(0.1);
    it.push(snap(0, { a: 0, b: 0 }), 0); it.push(snap(0.05, { a: 1 }), 0.05);
    expect([...it.sample(0.06).keys()]).toEqual(['a']);
  });
  it('after one long stall of the host, playback catches up instead of staying past the newest snap', () => {
    const it = new Interp(0.1);
    // 20 snaps/s; at t=1 the host freezes 0.5 s, then every snap arrives 0.5 s later than before
    for (let k = 0; k <= 20; k++) it.push(snap(k * 0.05, { a: k }), k * 0.05);
    for (let k = 21; k <= 120; k++) it.push(snap(k * 0.05, { a: k }), k * 0.05 + 0.5);
    // just after a snap arrives the sample still blends between two snaps, not held at the newest
    const x = it.sample(120 * 0.05 + 0.5 + 0.0125).get('a')!.x;
    expect(x).toBeLessThan(120 - 0.5);
    expect(x).toBeGreaterThan(116);
  });
});
