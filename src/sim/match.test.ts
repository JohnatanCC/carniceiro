import { describe, it, expect } from 'vitest';
import { canStand } from './body';
import { noInput, type Input } from './game';
import { Match, SIM_DT, MAX_QUEUE, spawnPoints } from './match';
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
    // in pairs, as a guest sends them, each pair sent twice
    for (let k = 2; k <= 30; k += 2) { mt.push('h', k, [fwd(), fwd()]); mt.push('h', k, [fwd(), fwd()]); mt.step(); mt.step(); }
    mt.push('h', 30, [noInput()]);
    mt.push('h', 31, [noInput()]);
    mt.step();
    expect(z0 - b.z).toBeCloseTo(1.45, 2);
    expect(mt.players.get('h')!.ack).toBe(31);
  });
  it('steps made up while the queue was empty use up the late inputs that arrive for them', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), z0 = b.z;
    mt.push('h', 1, [fwd()]); mt.step();
    mt.step(); mt.step(); // starved: repeats forward twice (seq 2 and 3 made up)
    const z3 = b.z;
    expect(z0 - z3).toBeCloseTo(3 * 2.9 / 60, 4);
    mt.push('h', 4, [fwd(), fwd(), noInput()]); mt.step();
    expect(mt.players.get('h')!.ack).toBe(4);
    expect(b.z).toBe(z3); // seq 2 and 3 were already played (made up); seq 4 stands still
  });
  it('nothing is owed before a player sends anything, and at most half a second is', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), z0 = b.z;
    for (let k = 0; k < 120; k++) mt.step(); // still loading
    mt.push('h', 1, [fwd()]); mt.step();
    expect(z0 - b.z).toBeCloseTo(2.9 / 60, 4);
    for (let k = 0; k < 120; k++) mt.step(); // a long stall: 2 s made up, only 0.5 s owed
    const z1 = b.z;
    mt.push('h', 92, Array.from({ length: 91 }, () => noInput()));
    mt.step();
    expect(mt.players.get('h')!.queue.length).toBeLessThanOrEqual(MAX_QUEUE);
    expect(b.z).toBe(z1);
  });
  it('a press inside skipped (owed) inputs is not lost', () => {
    const mt = trio(), w = mt.map.windows.find((x) => x.level === 0)!;
    const b = put(mt, 'h', w.passX ? { x: w.cx - 0.5, z: w.cz + 0.5 } : { x: w.cx + 0.5, z: w.cz - 0.5 });
    const look = { ...noInput(), yaw: w.passX ? -Math.PI / 2 : Math.PI };
    mt.push('h', 1, [look]); mt.step();
    mt.step(); // starved: seq 2 made up
    mt.push('h', 3, [{ ...look, interactPressed: true }, look]); // seq 2 (skipped) held the press
    mt.step();
    expect(b.vault).not.toBeNull();
  });
  it('a queue that piles up (after a host stall) is cut back, so the delay does not last', () => {
    const mt = trio();
    mt.push('h', 40, Array.from({ length: 40 }, () => noInput()));
    mt.step();
    const p = mt.players.get('h')!;
    expect(p.queue.length).toBeLessThanOrEqual(MAX_QUEUE);
    expect(p.ack).toBe(40 - p.queue.length);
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
