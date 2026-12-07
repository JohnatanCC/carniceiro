import { describe, it, expect } from 'vitest';
import { Game, noInput } from './game';
import { W, H, idx, rampHeight, surface, type SpiralRamp } from './map';
import type { LayoutDef } from './layout';

/**
 * A tower like the CT: walls x/z 30–35, a solid 2×2 core (32–33), a ring of 12 cells. The landing is the three
 * north-west cells (31..33, 31) with a door north at (32,30); nine steps go round clockwise from (34,31) to (31,32),
 * 3/4 of a turn up; the top step leaves west through (30,32) onto a footbridge on the upper floor (26..30, 32..33),
 * which ends on an upper corridor (20..25, 32..33).
 */
const SPIRAL: SpiralRamp = { kind: 'spiral', x0: 31, z0: 31, x1: 34, z1: 34, cx: 33, cz: 33, a0: Math.atan2(-1.5, 1), turn: 1.5 * Math.PI };
const STEPS: [number, number][] = [[34, 31], [34, 32], [34, 33], [34, 34], [33, 34], [32, 34], [31, 34], [31, 33], [31, 32]];
function tower(): LayoutDef {
  const g = [0, 1].map(() => Array.from({ length: W }, () => [...'#'.repeat(W)]));
  const fill = (l: number, x0: number, z0: number, x1: number, z1: number, c: string) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g[l][z][x] = c; };
  fill(0, 20, 20, 40, 29, '.'); fill(0, 20, 30, 29, 40, '.');   // the yard round the tower, on the ground
  fill(0, 31, 31, 33, 31, '.'); g[0][30][32] = 'D';              // landing and door
  for (const [x, z] of STEPS) { g[0][z][x] = '^'; g[1][z][x] = '^'; }
  fill(1, 20, 32, 30, 33, '.');                                    // footbridge and upper corridor
  for (const [x, z] of [[21, 21], [22, 21], [23, 21]]) g[0][z][x] = 'c';
  return {
    floors: g.map((rows) => rows.map((r) => r.join(''))) as [string[], string[]],
    zones: [], ramps: [SPIRAL], marks: {},
    spawn: { x: 32.5, z: 27.5, yaw: 0 }, monsterSpawn: { level: 0, x: 21.5, z: 38.5 },
    exit: { x: 25.5, z: 20.5, cx: 25, cz: 19 },
  };
}
const mk = () => { const g = new Game(1, { layout: tower(), skillChecks: false, hands: false }); g.monster.update = () => {}; g.monster.hear = () => {}; return g; };
/** walks the player toward (x,z) for up to `secs`; yaw so that forward points at the target */
const walkTo = (g: Game, x: number, z: number, secs = 4) => {
  const p = g.player;
  for (let k = 0; k < secs * 60 && Math.hypot(x - p.x, z - p.z) > 0.15; k++) g.update(1 / 60, { ...noInput(), mz: 1, yaw: Math.atan2(-(x - p.x), -(z - p.z)) });
};

describe('escada em espiral', () => {
  it('a altura sobe com o ângulo, de 0 no começo a H no fim, sem saltos', () => {
    const hs = STEPS.map(([x, z]) => rampHeight(SPIRAL, x + 0.5, z + 0.5));
    for (let k = 1; k < hs.length; k++) { expect(hs[k]).toBeGreaterThan(hs[k - 1]); expect(hs[k] - hs[k - 1]).toBeLessThan(0.7); }
    expect(rampHeight(SPIRAL, 34.05, 31.5)).toBeLessThan(0.2);
    expect(rampHeight(SPIRAL, 31.5, 32.05)).toBeGreaterThan(H - 0.2);
  });
  it('só as células de degrau são rampa; o patamar e o miolo não', () => {
    const m = mk().map;
    for (const [x, z] of STEPS) expect(m.ramp[idx(x, z)]).toBe(1);
    expect(m.ramp[idx(32, 31)]).toBe(0); expect(m.ramp[idx(32, 32)]).toBe(0);
  });
  it('do patamar, pela porta, sobe a espiral até a passarela do andar de cima', () => {
    const g = mk(), p = g.player;
    Object.assign(p, { x: 32.5, z: 28.5, y: 0 });
    let maxOff = 0;
    for (const [x, z] of [[32.5, 31.5], [33.5, 31.5], ...STEPS.map(([x, z]) => [x + 0.5, z + 0.5]), [30.5, 32.5], [27.5, 32.5]] as [number, number][]) {
      walkTo(g, x, z);
      const c = idx(Math.floor(p.x), Math.floor(p.z));
      if (g.map.ramp[c]) maxOff = Math.max(maxOff, Math.abs(p.y - rampHeight(SPIRAL, p.x, p.z)));
    }
    expect(p.x).toBeLessThan(28.2); expect(p.y).toBeCloseTo(H, 1);
    expect(maxOff).toBeLessThan(0.05);
  });
  it('do patamar não se entra no último degrau, e de lá de cima não se cai no patamar', () => {
    const g = mk(), p = g.player;
    Object.assign(p, { x: 31.5, z: 31.5, y: 0 });
    for (let k = 0; k < 90; k++) g.update(1 / 60, { ...noInput(), mz: 1, yaw: Math.PI }); // toward +z
    expect(p.z).toBeLessThan(32); expect(p.y).toBe(0);
    Object.assign(p, { x: 31.5, z: 32.5 }); p.y = rampHeight(SPIRAL, p.x, p.z);
    for (let k = 0; k < 90; k++) g.update(1 / 60, { ...noInput(), mz: 1, yaw: 0 });         // toward -z
    expect(p.z).toBeGreaterThan(31.9); expect(p.y).toBeGreaterThan(H - 0.7);
    expect(surface(g.map, 31.5, 31.5, H - 0.3)).toBeNull();
  });
  it('a navegação acha o caminho do pátio até a passarela', () => {
    const g = mk();
    const path = g.nav.findPath({ x: 25.5, y: 0, z: 25.5 }, { x: 22.5, y: H, z: 32.5 });
    expect(path).not.toBeNull();
    expect(path![path!.length - 1].y).toBeCloseTo(H, 1);
  });
});
