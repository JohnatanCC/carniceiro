import { describe, it, expect } from 'vitest';
import { noInput, type Input } from './game';
import { Match } from './match';
import { SON_HP } from './mrules';
import { lane } from './testLane';
import { BotPesadelo, BotSonhador } from './bots';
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

/** a match with the dreamer bot and a nightmare standing still (a person away from the keys) */
const setupSon = (opts: { size?: 'pequeno' | 'grande'; keys?: number } = {}) => {
  const mt = new Match(11, [{ id: 'bot:1', side: 'sonhador' }, { id: 'p', side: 'pesadelo' }], { size: opts.size ?? 'grande', keys: opts.keys ?? 3 });
  const r = rng(5), bot = new BotSonhador('bot:1', () => r.next());
  let seq = 0;
  const run = (secs: number, until?: () => boolean) => {
    for (let k = 0; k < secs * 60; k++) {
      seq++; mt.push('p', seq, [noInput()]); mt.push('bot:1', seq, [bot.think(mt)]); mt.step();
      if (until?.()) return true;
    }
    return false;
  };
  const me = mt.players.get('bot:1')!, pes = mt.players.get('p')!;
  return { mt, bot, run, b: me.body, son: me.son!, p: pes.body };
};

/** the nightmare taken out of the school (a person away from the keys, somewhere it never meets the bot) */
const away = (p: { x: number; y: number; z: number }) => { p.x = 0.5; p.z = 0.5; p.y = -50; };

describe('o bot sonhador', () => {
  it('goes to the nearest container and searches it, answering the skill checks', () => {
    const { mt, run, b } = setupSon();
    const c = mt.map.containers.filter((x) => x.level === 0).sort((p, q) => Math.hypot(p.cx - b.x, p.cz - b.z) - Math.hypot(q.cx - b.x, q.cz - b.z))[0];
    expect(run(25, () => c.searched)).toBe(true);
  });
  it('with a key in hand it goes to a door and puts it in', () => {
    const { mt, run, son } = setupSon();
    son.inv.keys = 1;
    expect(run(90, () => mt.doors.keys === 1)).toBe(true);
    expect(son.inv.keys).toBe(0);
  });
  it('once the doors open it runs out', () => {
    const { mt, run, son } = setupSon();
    mt.doors.open = true; mt.doors.timer = 180;
    expect(run(90, () => son.life === 'fugiu')).toBe(true);
  });
  it('runs from a nightmare it sees coming', () => {
    const { mt, run, b, p } = setupSon(), l = lane(mt.map);
    at(b, { x: l.x, z: l.z - 6 }); b.yaw = Math.PI; at(p, { x: l.x, z: l.z - 1.5 }); p.yaw = 0;
    run(3);
    expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeGreaterThan(9);
  });
  it('cornered at the end of a corridor, it still gets out past the nightmare', () => {
    const { mt, run, b, p } = setupSon(), l = lane(mt.map);
    at(b, l); b.yaw = Math.PI; at(p, { x: l.x, z: l.z - 5 });
    run(5);
    expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeGreaterThan(8);
  });
  it('left alone in a small school it finds the keys, opens the doors and escapes', () => {
    const { run, son, p } = setupSon({ size: 'pequeno', keys: 2 });
    away(p);
    expect(run(420, () => son.life === 'fugiu')).toBe(true);
  }, 60000);
  it('its input is well-formed, and empty once it is dead', () => {
    const { mt, bot, son } = setupSon();
    const i: Input = bot.think(mt);
    for (const k of Object.keys(noInput()) as (keyof Input)[]) expect(i[k]).not.toBeUndefined();
    son.life = 'morto';
    expect(bot.think(mt)).toMatchObject({ mx: 0, mz: 0, interact: false, firePressed: false });
  });
});
