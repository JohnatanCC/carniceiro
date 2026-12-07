import { describe, it, expect } from 'vitest';
import { noInput, type Input } from './game';
import { Match } from './match';
import { SON_HP } from './mrules';
import { lane } from './testLane';
import { BotPesadelo } from './bots';
import { rng } from './rng';

/** a match with one dreamer standing still and the nightmare bot; `steps` fixed steps of both */
const setup = (kind?: 'zelador') => {
  const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'bot:1', side: 'pesadelo', ...(kind ? { kind } : {}) }]);
  const r = rng(3), bot = new BotPesadelo('bot:1', () => r.next());
  let seq = 0;
  const run = (secs: number, until?: () => boolean) => {
    for (let k = 0; k < secs * 60; k++) {
      seq++; mt.push('h', seq, [noInput()]); mt.push('bot:1', seq, [bot.think(mt)]); mt.step();
      if (until?.()) return true;
    }
    return false;
  };
  return { mt, bot, run, b: mt.players.get('bot:1')!.body, h: mt.players.get('h')!.body, son: () => mt.players.get('h')!.son! };
};
const at = (body: { x: number; y: number; z: number }, p: { x: number; z: number }) => { body.x = p.x; body.z = p.z; body.y = 0; };

describe('o bot pesadelo', () => {
  it('sees a dreamer down the corridor, runs at him and strikes', () => {
    const { run, b, h, son } = setup(), l = lane(setup().mt.map);
    at(b, l); b.yaw = 0; at(h, { x: l.x, z: l.z - 5.5 });
    expect(run(12, () => son().hp < SON_HP)).toBe(true);
  });
  it('the Zelador bot strikes too', () => {
    const { run, b, h, son } = setup('zelador'), l = lane(setup().mt.map);
    at(b, l); b.yaw = 0; at(h, { x: l.x, z: l.z - 5.5 });
    expect(run(14, () => son().hp < SON_HP)).toBe(true);
  });
  it('with nobody in sight it walks the school instead of standing still', () => {
    const { run, b } = setup(), seen = new Set<string>();
    let dist = 0, px = b.x, pz = b.z;
    for (let k = 0; k < 20; k++) { run(1); dist += Math.hypot(b.x - px, b.z - pz); px = b.x; pz = b.z; seen.add(`${Math.floor(b.x / 3)},${Math.floor(b.z / 3)}`); }
    expect(dist).toBeGreaterThan(12);
    expect(seen.size).toBeGreaterThan(4);
  });
  it('a noise draws it: it heads where the alarm went off', () => {
    const { mt, run, b } = setup(), l = lane(mt.map);
    at(b, l); const goal = { x: l.x, y: 0, z: l.z - 6 };
    const d0 = Math.hypot(b.x - goal.x, b.z - goal.z);
    mt.alert(goal.x, goal.y, goal.z);
    run(2.5);
    expect(Math.hypot(b.x - goal.x, b.z - goal.z)).toBeLessThan(d0 - 2);
  });
  it('its input is always a well-formed input', () => {
    const { mt, bot } = setup();
    const i: Input = bot.think(mt);
    for (const k of Object.keys(noInput()) as (keyof Input)[]) expect(i[k]).not.toBeUndefined();
    expect(Number.isFinite(i.yaw)).toBe(true);
  });
});
