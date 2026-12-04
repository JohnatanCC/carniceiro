import { describe, it, expect } from 'vitest';
import { Game, noInput, Input } from './game';
import { H, surface } from './map';
import { handSpots, HAND_COUNT, GRAB_R, GONE_TIME, type Hand } from './hands';
import { rng } from './rng';

interface Heard { radius: number; kind: string }
const mk = (seed = 1) => {
  const g = new Game(seed, { skillChecks: false }); g.monster.update = () => {};
  const heard: Heard[] = []; g.monster.hear = (n) => { heard.push({ radius: n.radius, kind: n.kind }); };
  return { g, heard };
};
const step = (g: Game, secs: number, inp: Partial<Input>) => { for (let t = 0; t < secs - 1e-9; t += 0.05) g.update(0.05, { ...noInput(), ...inp, yaw: inp.yaw ?? g.player.yaw }); };
/** Player `d` m out from hand h (along its normal), facing it. Other hands are moved out of the way. */
const near = (g: Game, h: Hand, d: number) => {
  const s = h.spot;
  for (const o of g.hands.list) if (o !== h) o.state = 'gone', o.t = -1e9;
  g.player.x = s.x + s.nx * d; g.player.z = s.z + s.nz * d; g.player.y = s.level * H;
  g.player.yaw = Math.atan2(s.nx, s.nz); // faces back toward the hand (forward is -sin, -cos)
  return g.player.yaw;
};

describe('A Mão: pontos', () => {
  it('cerca de 20 pontos, ≥4 m entre si, ≥8 m do início e da saída, em chão livre', () => {
    const { g } = mk(), spots = handSpots(g.map, rng(5));
    expect(spots.length).toBeGreaterThanOrEqual(14); expect(spots.length).toBeLessThanOrEqual(20);
    for (const s of spots) {
      expect(surface(g.map, s.x, s.z, s.level * H)).not.toBeNull();
      expect(Math.hypot(s.x - g.map.spawn.x, s.z - g.map.spawn.z) >= 8 || s.level !== 0).toBe(true);
      expect(Math.hypot(s.x - g.map.exit.x, s.z - g.map.exit.z) >= 8 || s.level !== 0).toBe(true);
      // standing at the normal side is possible (the player can reach it)
      expect(surface(g.map, s.x + s.nx * 0.6, s.z + s.nz * 0.6, s.level * H)).not.toBeNull();
      for (const o of spots) if (o !== s && o.level === s.level) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(4);
    }
    expect(spots.some((s) => s.mount === 'wall')).toBe(true); expect(spots.some((s) => s.mount === 'floor')).toBe(true);
  });
  it('6 ativas, nos dois andares, em pontos diferentes', () => {
    const { g } = mk(), l = g.hands.list;
    expect(l.length).toBe(HAND_COUNT);
    expect(new Set(l.map((h) => h.spot)).size).toBe(HAND_COUNT);
    expect(new Set(l.map((h) => h.spot.level)).size).toBe(2);
  });
});

describe('A Mão: agarrão', () => {
  it('andando perto: preso 1 s, barulho de 30 m, e ela some do ponto', () => {
    const { g, heard } = mk(), h = g.hands.list[0]; near(g, h, 0.6);
    step(g, 0.05, { mz: 1 });
    expect(g.player.held).toBeGreaterThan(0.9); expect(h.state).toBe('grab');
    expect(heard).toContainEqual({ radius: 30, kind: 'hand' });
    expect(g.events.some((e) => e.type === 'handGrab')).toBe(true);
    const x = g.player.x, z = g.player.z; step(g, 0.9, { mz: 1 });
    expect(Math.hypot(g.player.x - x, g.player.z - z)).toBeLessThan(1e-6); // held: no walking
    step(g, 0.2, { mz: 1 }); expect(g.player.held).toBe(0);
    step(g, 1, {}); expect(h.state === 'gone' || h.state === 'hidden').toBe(true);
  });
  it('correndo: preso 1,4 s', () => {
    const { g } = mk(), h = g.hands.list[0]; near(g, h, 0.6);
    step(g, 0.05, { mz: 1, run: true });
    expect(g.player.held).toBeGreaterThan(1.3);
  });
  it('agachado passa sem ser agarrado', () => {
    const { g, heard } = mk(), h = g.hands.list[0]; near(g, h, 0.6);
    step(g, 0.3, { mz: 1, sneak: true });
    expect(g.player.held).toBe(0); expect(heard.some((n) => n.kind === 'hand')).toBe(false);
  });
  it('parado não agarra; longe (> 0,8 m) também não', () => {
    const { g } = mk(), h = g.hands.list[0]; near(g, h, 0.6);
    step(g, 0.5, {}); expect(g.player.held).toBe(0);
    near(g, h, GRAB_R + 0.6); step(g, 0.05, { mx: 1 }); expect(g.player.held).toBe(0);
  });
  it('depois de soltar não agarra de novo de imediato', () => {
    const { g } = mk(), h = g.hands.list[0]; near(g, h, 0.6);
    step(g, 0.05, { mz: 1 }); step(g, 1.1, {});
    expect(g.player.held).toBe(0);
    let grabs = 0; for (let k = 0; k < 20; k++) { near(g, h, 0.5); g.hands.list.forEach((o) => { if (o !== h) o.state = 'gone'; }); step(g, 0.05, { mx: 1 }); if (g.player.held > 0) grabs++; }
    expect(grabs).toBe(0);
  });
});

describe('A Mão: avisos e lanterna', () => {
  it('a menos de 4 m os dedos saem; longe volta a esconder', () => {
    const { g } = mk(), h = g.hands.list[0];
    near(g, h, 6); step(g, 0.1, {}); expect(h.state).toBe('hidden');
    near(g, h, 3); step(g, 0.1, {}); expect(h.state).toBe('emerging');
    near(g, h, 6); step(g, 0.1, {}); expect(h.state).toBe('hidden');
  });
  it('arranha a até 6 m', () => {
    const { g } = mk(), h = g.hands.list[0]; near(g, h, 5); step(g, 4, {});
    expect(g.events.some((e) => e.type === 'handScratch' && e.id === h.id)).toBe(true);
  });
  it('lanterna nela por 1,5 s: recua e volta depois de 25 s', () => {
    const { g } = mk(), h = g.hands.list[0], yaw = near(g, h, 3);
    step(g, 1.3, { light: true, yaw }); expect(h.state).toBe('emerging');
    step(g, 0.3, { light: true, yaw }); expect(h.state === 'retract' || h.state === 'gone').toBe(true);
    step(g, GONE_TIME - 2, {}); expect(h.state).toBe('gone');
    step(g, 3, {}); expect(h.state).not.toBe('gone');
  });
  it('lanterna desligada ou apontada para o outro lado não conta', () => {
    const { g } = mk(), h = g.hands.list[0], yaw = near(g, h, 3);
    step(g, 2, { light: false, yaw }); expect(h.state).toBe('emerging');
    step(g, 2, { light: true, yaw: yaw + Math.PI }); expect(h.state).toBe('emerging');
  });
  it('a mão escondida longe muda de ponto em até 90 s', () => {
    const { g } = mk(), before = g.hands.list.map((h) => h.spot);
    g.player.x = g.map.spawn.x; g.player.z = g.map.spawn.z;
    step(g, 91, {});
    const after = g.hands.list.map((h) => h.spot);
    expect(after.some((s, i) => s !== before[i])).toBe(true);
    expect(new Set(after).size).toBe(HAND_COUNT);
  });
});
