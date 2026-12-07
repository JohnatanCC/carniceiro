import { describe, it, expect } from 'vitest';
import { buildMap, FLOOR, idx, W, type GameMap } from './map';
import { canStand, stepBody, vaultWindow, windowAhead, type Body } from './body';
import { noInput, type Input } from './game';

const body = (x: number, z: number, yaw = 0): Body => ({ x, y: 0, z, yaw, vault: null, moving: false, running: false, sneaking: false });
const fwd = (o: Partial<Input> = {}): Input => ({ ...noInput(), mz: 1, ...o });
const DT = 1 / 60;
const walk = (m: GameMap, b: Body, secs: number, inp: Input, mul = 1) => { for (let i = 0; i < Math.round(secs / DT); i++) stepBody(m, b, inp, DT, mul); };

/** A spot on the ground floor with 6 m of free floor straight ahead (yaw 0 looks toward -z). */
function lane(m: GameMap): Body {
  for (let cz = W - 2; cz > 7; cz--) for (let cx = 1; cx < W - 1; cx++) {
    if (m.cells[0][idx(cx, cz)] !== FLOOR) continue;
    const b = body(cx + 0.5, cz + 0.5);
    let free = true;
    for (let d = 0; d <= 6 && free; d += 0.1) free = canStand(m, b, b.x, b.z - d);
    if (free) return b;
  }
  throw new Error('no lane');
}

describe('body movement', () => {
  const m = buildMap(7);
  it('walks 2.9 m, runs 4.6 m and sneaks 1.4 m in a second', () => {
    for (const [inp, dist] of [[fwd(), 2.9], [fwd({ run: true }), 4.6], [fwd({ sneak: true }), 1.4]] as const) {
      const b = lane(m), z0 = b.z;
      walk(m, b, 1, inp);
      expect(z0 - b.z).toBeCloseTo(dist, 2);
      expect(b.moving).toBe(true);
    }
  });
  it('a speed boost makes it a run at 1.5x', () => {
    const b = lane(m), z0 = b.z;
    walk(m, b, 0.5, fwd(), 1.5);
    expect(z0 - b.z).toBeCloseTo(4.6 * 1.5 * 0.5, 2);
    expect(b.running).toBe(true);
  });
  it('does not pass through a wall', () => {
    const b = lane(m);
    walk(m, b, 30, fwd({ run: true }));
    expect(canStand(m, b, b.x, b.z)).toBe(true);
    expect(m.cells[0][idx(Math.floor(b.x), Math.floor(b.z))]).toBe(FLOOR);
  });
  it('a window vault takes 0.85 s (0.5 running) and lands on the other side', () => {
    const w = m.windows.find((x) => x.level === 0)!;
    for (const [fast, dur] of [[false, 0.85], [true, 0.5]] as const) {
      const b = w.passX ? body(w.cx - 0.5, w.cz + 0.5, -Math.PI / 2) : body(w.cx + 0.5, w.cz - 0.5, Math.PI);
      expect(windowAhead(m, b)?.id).toBe(w.id);
      expect(vaultWindow(m, b, w, fast)).toBe(true);
      walk(m, b, dur - 2 * DT, noInput());
      expect(b.vault).not.toBeNull();
      walk(m, b, 3 * DT, noInput());
      expect(b.vault).toBeNull();
      if (w.passX) expect(b.x).toBeCloseTo(w.cx + 1.5); else expect(b.z).toBeCloseTo(w.cz + 1.5);
    }
  });
  it('determinism: two maps from the same seed, the same 600 inputs, the same positions', () => {
    const a = buildMap(7), c = buildMap(7);
    expect(a.cells).toEqual(c.cells); expect(a.block).toEqual(c.block);
    const ba = lane(a), bc = lane(c);
    for (let i = 0; i < 600; i++) {
      const inp: Input = { ...noInput(), mx: Math.sin(i * 0.37), mz: Math.cos(i * 0.11), yaw: i * 0.013, run: i % 90 < 40, sneak: i % 200 > 170 };
      stepBody(a, ba, inp, DT); stepBody(c, bc, inp, DT);
    }
    expect(ba).toEqual(bc);
  });
});

describe('vault duration', () => {
  it('vaultWindow with a duration takes that long', () => {
    const m = buildMap(7), w = m.windows.find((x) => x.level === 0)!;
    const b = w.passX ? body(w.cx - 0.5, w.cz + 0.5, -Math.PI / 2) : body(w.cx + 0.5, w.cz - 0.5, Math.PI);
    expect(vaultWindow(m, b, w, false, 1.7)).toBe(true);
    expect(b.vault!.dur).toBe(1.7);
  });
});

describe('stair ramps', () => {
  it('walking off the side of a ramp never leaves the body where it cannot stand', () => {
    const m = buildMap(3, undefined, { keys: 5, size: 'medio' });
    let bad = 0, tried = 0;
    for (let i = 0; i < W * W; i++) {
      if (!m.ramp[i]) continue;
      const cx = i % W, cz = Math.floor(i / W);
      for (const [ox, oz] of [[0.5, 0.35], [0.5, 0.65], [0.35, 0.5], [0.65, 0.5]]) for (let a = 0; a < 16; a++) {
        const x = cx + ox, z = cz + oz;
        const b: Body = { x, y: 0, z, yaw: (a / 16) * Math.PI * 2, vault: null, moving: false, running: false, sneaking: false };
        // stand it on the ramp at its height there
        for (const h of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) { b.y = h; if (canStand(m, b, x, z)) break; }
        if (!canStand(m, b, x, z)) continue;
        tried++;
        for (let k = 0; k < 40; k++) { stepBody(m, b, { ...noInput(), mz: 1, yaw: b.yaw }, 1 / 60, 1.15); if (!canStand(m, b, b.x, b.z)) { bad++; break; } }
      }
    }
    expect(tried).toBeGreaterThan(50);
    expect(bad).toBe(0);
  });
  it('a body already stuck where it cannot stand can walk out', () => {
    const m = buildMap(3, undefined, { keys: 5, size: 'medio' });
    // the spot the bots found: beside the foot of a ramp, on the floor, grazing the ramp
    const b: Body = { x: 8.42, y: 0, z: 4.04, yaw: Math.PI, vault: null, moving: false, running: false, sneaking: false };
    expect(canStand(m, b, b.x, b.z)).toBe(false);
    for (let k = 0; k < 30; k++) stepBody(m, b, { ...noInput(), mz: 1, yaw: Math.PI }, 1 / 60);
    expect(canStand(m, b, b.x, b.z)).toBe(true);
  });
});
