import { describe, it, expect } from 'vitest';
import { canStand } from './body';
import { noInput, type Input } from './game';
import { Match, SIM_DT, spawnPoints } from './match';
import { lane } from './testLane';
const fwd = (): Input => ({ ...noInput(), mz: 1 });
const trio = () => new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }]);
const put = (mt: Match, id: string, at: { x: number; z: number }) => { const b = mt.players.get(id)!.body; b.x = at.x; b.z = at.z; b.y = 0; return b; };

describe('Match', () => {
  it('two dreamers and a nightmare spawn on different free cells', () => {
    const mt = trio();
    const bodies = [...mt.players.values()].map((p) => p.body);
    const cells = new Set(bodies.map((b) => `${Math.floor(b.x)},${Math.floor(b.z)}`));
    expect(cells.size).toBe(3);
    for (const b of bodies) expect(canStand(mt.map, b, b.x, b.z)).toBe(true);
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    expect(near(mt.players.get('h')!.body, mt.map.spawn)).toBeLessThan(near(mt.players.get('g2')!.body, mt.map.spawn));
    expect(spawnPoints(mt.map, 4, mt.map.spawn)).toHaveLength(4);
  });
  it('60 forward inputs over 60 steps walk ~2.9 m; ack follows seq; an empty queue repeats the last move', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), z0 = b.z;
    mt.push('h', 60, Array.from({ length: 60 }, fwd));
    for (let i = 0; i < 60; i++) mt.step();
    expect(z0 - b.z).toBeCloseTo(2.9, 2);
    expect(mt.players.get('h')!.ack).toBe(60);
    expect(mt.time).toBeCloseTo(60 * SIM_DT);
    for (let i = 0; i < 30; i++) mt.step();
    expect(z0 - b.z).toBeCloseTo(2.9 * 1.5, 2);
    expect(mt.players.get('h')!.ack).toBe(60);
  });
  it('a resent input (seq already queued) is not applied twice', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), z0 = b.z;
    mt.push('h', 30, Array.from({ length: 30 }, fwd));
    mt.push('h', 30, Array.from({ length: 30 }, fwd));
    for (let i = 0; i < 30; i++) mt.step();
    mt.push('h', 30, [noInput()]);
    mt.push('h', 31, [noInput()]);
    mt.step();
    expect(z0 - b.z).toBeCloseTo(1.45, 2);
    expect(mt.players.get('h')!.ack).toBe(31);
  });
  it('remove takes the player out of the snap', () => {
    const mt = trio();
    mt.remove('g1');
    expect(mt.snap().players.map((p) => p.id).sort()).toEqual(['g2', 'h']);
  });
  it('interactPressed facing a window starts the vault', () => {
    const mt = trio(), w = mt.map.windows.find((x) => x.level === 0)!;
    const b = put(mt, 'h', w.passX ? { x: w.cx - 0.5, z: w.cz + 0.5 } : { x: w.cx + 0.5, z: w.cz - 0.5 });
    mt.push('h', 1, [{ ...noInput(), yaw: w.passX ? -Math.PI / 2 : Math.PI, interactPressed: true }]);
    mt.step();
    expect(b.vault).not.toBeNull();
    expect(mt.snap().players.find((p) => p.id === 'h')!.vault).not.toBeNull();
  });
});
