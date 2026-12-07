import { describe, it, expect } from 'vitest';
import { Game, noInput } from './game';
import { rampHeight, idx, FLOOR, isSpiral, type StraightRamp } from './map';

const mk = () => { const g = new Game(1, { skillChecks: false, hands: false }); g.monster.update = () => {}; g.monster.hear = () => {}; return g; };
/** the straight stairs (the spiral has its own test) */
const straight = (g: Game) => g.map.ramps.filter((r): r is StraightRamp => !isSpiral(r));
/** Walks from the low end toward the high end at lateral offset zo, swaying ±sway rad; returns how far up it got. */
const climb = (r: StraightRamp, zo: number, sway: number) => {
  const g = mk(), p = g.player, dirX = r.rise === 1 ? 1 : -1;
  p.x = r.rise === 1 ? r.x0 + 0.4 : r.x1 + 0.6; p.z = r.z0 + zo; p.y = rampHeight(r, p.x);
  const yaw = Math.atan2(-dirX, 0);
  let maxOff = 0;
  for (let k = 0; k < 300; k++) {
    g.update(1 / 60, { ...noInput(), mz: 1, yaw: yaw + (p.y < 0.75 ? 0 : k % 40 < 20 ? sway : -sway) });
    if (p.x > r.x0 && p.x < r.x1 + 1 && p.z > r.z0 && p.z < r.z1 + 1) maxOff = Math.max(maxOff, Math.abs(p.y - rampHeight(r, p.x)));
  }
  return { y: p.y, maxOff, p };
};

describe('escada', () => {
  it('subir colado nas bordas, ziguezagueando, não trava', () => {
    const g = mk();
    for (const r of straight(g)) for (const zo of [0.3, 0.45, 1.55, 1.7]) for (const sway of [0, 0.4]) {
      const { y, maxOff } = climb(r, zo, sway);
      expect(y, `rampa ${r.x0},${r.z0} zo=${zo} sway=${sway}`).toBeGreaterThan(3.0);
      expect(maxOff).toBeLessThan(0.05);
    }
  });
  it('subir reto com o corpo passando da borda (lado com chão) não trava em 0,7 m', () => {
    const g = mk(); let n = 0;
    for (const r of straight(g)) for (const [zo, side] of [[0.15, r.z0 - 1], [r.z1 + 1 - r.z0 - 0.15, r.z1 + 1]]) {
      if (g.map.cells[0][idx(r.x0 + 4, side)] !== FLOOR) continue;
      n++; const { y } = climb(r, zo, 0); expect(y, `rampa ${r.x0} zo=${zo}`).toBeGreaterThan(3.0);
    }
    expect(n).toBeGreaterThan(0);
  });
  it('no meio da subida não dá para sair pela lateral (nem flutuar)', () => {
    const g = mk();
    for (const r of straight(g)) {
      const p = g.player; p.x = (r.x0 + r.x1 + 1) / 2; p.z = r.z0 + 1; p.y = rampHeight(r, p.x);
      for (const side of [0, Math.PI]) {
        for (let k = 0; k < 90; k++) g.update(1 / 60, { ...noInput(), mz: 1, yaw: side });
        expect(p.z).toBeGreaterThan(r.z0 - 0.31); expect(p.z).toBeLessThan(r.z1 + 1.31);
        expect(Math.abs(p.y - rampHeight(r, p.x))).toBeLessThan(0.05);
      }
    }
  });
});
