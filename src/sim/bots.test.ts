import { describe, it, expect } from 'vitest';
import { noInput, type Input } from './game';
import { Match } from './match';
import { SON_HP } from './mrules';
import { lane } from './testLane';
import { BotPesadelo, BotSonhador, SON_ACERTO, type SonOpts } from './bots';
import { H, W, FLOOR, idx } from './map';
import { canStand } from './body';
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
const setupSon = (opts: { size?: 'pequeno' | 'grande'; keys?: number; bot?: SonOpts; mate?: boolean } = {}) => {
  const mt = new Match(11, [{ id: 'bot:1', side: 'sonhador' }, { id: 'p', side: 'pesadelo' }, ...(opts.mate ? [{ id: 'h', side: 'sonhador' as const }] : [])], { size: opts.size ?? 'grande', keys: opts.keys ?? 3 });
  const r = rng(5), bot = new BotSonhador('bot:1', () => r.next(), opts.bot);
  let seq = 0;
  const run = (secs: number, until?: () => boolean) => {
    for (let k = 0; k < secs * 60; k++) {
      seq++; mt.push('p', seq, [noInput()]); if (opts.mate) mt.push('h', seq, [noInput()]); mt.push('bot:1', seq, [bot.think(mt)]); mt.step();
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

/** a standing barricade on the ground floor across x (it blocks going along z), with room on both sides */
const palletAcrossX = (mt: Match) => mt.map.pallets.find((pl) => pl.level === 0 && pl.alongX && pl.state === 'up'
  && [-3, 3].every((d) => mt.map.cells[0][idx(pl.cells[0][0], pl.cells[0][1] + d)] === FLOOR))!;
const NOW: SonOpts = { reacao: [0, 0] };

describe('o bot sonhador mediano', () => {
  it('drops a barricade between itself and the nightmare on its heels, and stuns it if under', () => {
    const { mt, run, b, p } = setupSon({ bot: NOW }), pl = palletAcrossX(mt), [cx, cz] = pl.cells[0];
    b.x = cx + 0.5; b.z = cz + 0.5 + 0.45; b.y = 0; b.yaw = Math.PI;   // just past it, going +z
    p.x = cx + 0.5; p.z = cz + 0.5 - 3; p.y = 0; p.yaw = Math.PI;      // 3 m behind, coming
    expect(run(1.5, () => pl.state === 'down')).toBe(true);
    expect(b.z).toBeGreaterThan(cz + 1);                               // and it ended on its own side
  });
  it('never drops it with the nightmare on its own side (only once across)', () => {
    const { mt, run, b, p } = setupSon({ bot: NOW }), pl = palletAcrossX(mt), [cx, cz] = pl.cells[0];
    b.x = cx + 0.5; b.z = cz + 0.5 + 0.45; b.y = 0; b.yaw = 0;
    p.x = cx + 0.5; p.z = cz + 0.5 + 3.5; p.y = 0;
    run(3, () => pl.state === 'down');
    if (pl.state === 'down') expect(Math.sign(b.z - (cz + 0.5))).not.toBe(Math.sign(p.z - (cz + 0.5)));
  });
  it('shoots a nightmare closing in, which stuns it', () => {
    const { mt, run, b, p } = setupSon({ bot: { ...NOW, atira: 1, mira: 0, esconde: 0 } }), l = lane(mt.map), pes = mt.players.get('p')!.pes!;
    at(b, l); b.yaw = Math.PI; at(p, { x: l.x, z: l.z - 3.5 }); p.yaw = 0;
    expect(run(2, () => pes.stun > 0)).toBe(true);
  });
  it('hides in a locker close by when the nightmare is near but has not seen it, and comes out once it is gone', () => {
    const { mt, run, b, p, son } = setupSon({ bot: { ...NOW, esconde: 1, atira: 0 } });
    const lk = mt.map.lockers.find((l) => l.level === 0)!, f = mt.lockerFront(lk.id);
    b.x = f.x + lk.dx; b.z = f.z + lk.dz; b.y = 0;
    p.x = f.x + lk.dx * 7; p.z = f.z + lk.dz * 7; p.y = 0; p.yaw = Math.atan2(-lk.dx, -lk.dz);   // 6 m off, back turned (looking further out)
    if (!canStand(mt.map, p, p.x, p.z)) { p.x = f.x; p.z = f.z; p.y = 0; }
    expect(run(4, () => !!son.hide)).toBe(true);
    p.y = -50;   // gone
    expect(run(20, () => !son.hide)).toBe(true);
  });
  it('heals itself with the medkit once it is safe', () => {
    const { mt, run, son, p } = setupSon({ bot: NOW });
    p.y = -50; son.hp = 2; son.inv.medkit = 4;
    expect(run(15, () => son.hp === SON_HP)).toBe(true);
    expect(mt.players.get('bot:1')!.son!.inv.medkit).toBeLessThan(4);
  });
  it('helps a fallen teammate nearby back up', () => {
    const { mt, run, b, p } = setupSon({ bot: NOW, mate: true }), l = lane(mt.map), h = mt.players.get('h')!;
    p.y = -50; at(b, l); at(h.body, { x: l.x, z: l.z - 4 });
    mt.hurt('h', SON_HP);
    expect(h.son!.life).toBe('morto');
    expect(run(20, () => h.son!.life === 'vivo')).toBe(true);   // alone it would take RESPAWN_TIME
  });
  it('takes a moment to react to a nightmare it suddenly sees', () => {
    const { mt, bot, b, p } = setupSon({ bot: { reacao: [0.6, 0.6], esconde: 0, atira: 0 } }), l = lane(mt.map);
    at(b, { x: l.x, z: l.z - 6 }); b.yaw = 0; at(p, { x: l.x, z: l.z - 1 });
    let seq = 0; const step = () => { seq++; mt.push('p', seq, [noInput()]); const i = bot.think(mt); mt.push('bot:1', seq, [i]); mt.step(); return i; };
    for (let k = 0; k < 20; k++) expect(step().run).toBe(false);
    let ran = false; for (let k = 0; k < 60; k++) ran = step().run || ran;
    expect(ran).toBe(true);
  });
  it('gets about 70% of its skill checks right', () => {
    const { mt, bot, son } = setupSon({ bot: { reacao: [0, 0] } });
    let ok = 0;
    for (let id = 1; id <= 400; id++) { son.skill = { id, t: 0 } as typeof son.skill; const i = bot.think(mt); if (i.skillId === id && i.skillOk) ok++; }
    expect(ok / 400).toBeGreaterThan(SON_ACERTO - 0.08);
    expect(ok / 400).toBeLessThan(SON_ACERTO + 0.08);
  });
});
