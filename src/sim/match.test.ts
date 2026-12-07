import { describe, it, expect } from 'vitest';
import { canStand, SP_RUN } from './body';
import { HIDE_TIME, EXPOSE_TIME, LOCK_TIME, TELEPORT_TIME, POWER_CD, STEALTH_TIME, LOCKER_EXIT, LOCK_DELAY, KILL_TIME, OPEN_TIME, SON_HP, CHANCES, RESPAWN_TIME, REVIVE_MUL, PES_SPEED, SWING_TIME, PAUSE_HIT, PAUSE_MISS, HOLD_LUNGE, LUNGE_MAX, LUNGE_MUL, PES_VAULT, PES_BREAK, PALLET_STUN, HEAL_KIT, HEAL_HAND, ALERT_TIME, SHOT_STUN, SCRATCH_GAP, SCRATCH_LIFE, KEY_DEPOSIT, EXIT_WINDOW } from './mrules';
import { newSkill, BARRELS, START_SHELLS } from './rules';
import { rng } from './rng';
import { W, idx, FLOOR, B_NONE, surface } from './map';
import { TWISTED_HP } from './twisted';
import { noInput, SEARCH_TIME, type Input } from './game';
import { Match, SIM_DT, MAX_QUEUE, SKILL_TIMEOUT, spawnPoints, modsOf, scratchList, applyWorld, twistedList, handList } from './match';
import { lane } from './testLane';
import { ESCOLA } from './layoutData';
import type { LayoutDef } from './layout';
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
  it('a guest left behind by a stall (the most owed) still moves when it goes on at the same pace, in pairs', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map));
    mt.push('h', 1, [noInput()]); mt.step();
    for (let k = 0; k < 60; k++) mt.step(); // its tab froze for a second while the match went on
    const z0 = b.z;
    let seq = 1;
    for (let k = 0; k < 30; k++) { seq += 2; mt.push('h', seq, [fwd(), fwd()]); mt.step(); mt.step(); }
    expect(z0 - b.z).toBeGreaterThan(0.6 * 60 * 2.9 / 60); // most of a second of walking, not none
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

/** one input per step for `id`, as the network would bring them */
const drive = (mt: Match, id: string, i: Partial<Input>, steps: number) => {
  for (let k = 0; k < steps; k++) { const p = mt.players.get(id)!; mt.push(id, p.qseq + 1, [{ ...noInput(), yaw: p.body.yaw, ...i }]); mt.step(); }
};
const son = (mt: Match, id: string) => mt.players.get(id)!.son!;
const kill = (mt: Match, id: string) => { for (let k = 0; k < SON_HP; k++) { son(mt, id).invuln = 0; mt.hurt(id, 1); } };

describe('Match: vida e morte do sonhador', () => {
  it('four hits kill; with chances left the body stays and the dreamer respawns after 30 s far from the nightmare', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), at = { x: b.x, z: b.z };
    mt.hurt('h', 1);
    expect(son(mt, 'h').hp).toBe(SON_HP - 1); expect(son(mt, 'h').boost).toBeGreaterThan(0);
    mt.hurt('h', 1); // still invulnerable
    expect(son(mt, 'h').hp).toBe(SON_HP - 1);
    kill(mt, 'h');
    const s = son(mt, 'h');
    expect(s.life).toBe('morto'); expect(s.chances).toBe(CHANCES - 1);
    expect(s.corpse).toMatchObject({ x: at.x, z: at.z });
    drive(mt, 'h', {}, Math.round((RESPAWN_TIME - 0.5) / SIM_DT));
    expect(s.life).toBe('morto');
    drive(mt, 'h', {}, Math.round(1 / SIM_DT));
    expect(s.life).toBe('vivo'); expect(s.hp).toBe(SON_HP); expect(s.corpse).toBeNull();
    const pes = mt.players.get('g2')!.body;
    expect(Math.hypot(b.x - pes.x, b.z - pes.z)).toBeGreaterThan(25);
    expect(canStand(mt.map, b, b.x, b.z)).toBe(true);
  });
  it('a teammate holding E on the body makes the respawn 4x faster and brings them back beside it', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map)), at = { x: b.x, z: b.z };
    put(mt, 'g1', { x: at.x, z: at.z - 1 }).yaw = Math.PI; // looking at the body
    kill(mt, 'h');
    drive(mt, 'g1', { interact: true }, Math.round((RESPAWN_TIME / REVIVE_MUL + 0.2) / SIM_DT));
    expect(son(mt, 'h').life).toBe('vivo');
    expect(Math.hypot(b.x - at.x, b.z - at.z)).toBeLessThan(1);
    expect(son(mt, 'g1').action?.kind).not.toBe('revive');
  });
  it('the last death (no chances left) is final and drops the keys carried', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map));
    son(mt, 'h').chances = 0; son(mt, 'h').inv.keys = 2;
    kill(mt, 'h');
    expect(son(mt, 'h').life).toBe('fora'); expect(son(mt, 'h').inv.keys).toBe(0);
    expect(mt.dropped).toHaveLength(1);
    expect(mt.dropped[0]).toMatchObject({ n: 2, x: b.x, z: b.z });
    expect(mt.kills).toBe(1);
    drive(mt, 'h', {}, Math.round((RESPAWN_TIME + 1) / SIM_DT));
    expect(son(mt, 'h').life).toBe('fora');
  });
  it('dying cancels the actions of the dead and of whoever was healing them', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map));
    son(mt, 'g1').action = { kind: 'heal', target: 'h', progress: 0.5 };
    son(mt, 'h').action = { kind: 'search', target: 3, progress: 0.5 };
    b.vault = { fx: b.x, fz: b.z, tx: b.x, tz: b.z - 1, t: 0, dur: 1 };
    kill(mt, 'h');
    expect(son(mt, 'h').action).toBeNull(); expect(son(mt, 'g1').action).toBeNull(); expect(b.vault).toBeNull();
  });
  it('a dead dreamer does not move and cannot be hit', () => {
    const mt = trio(), b = put(mt, 'h', lane(mt.map));
    kill(mt, 'h');
    const z0 = b.z, left = son(mt, 'h').respawn;
    drive(mt, 'h', { mz: 1 }, 30);
    expect(b.z).toBe(z0);
    mt.hurt('h', 1);
    expect(son(mt, 'h').life).toBe('morto'); expect(son(mt, 'h').chances).toBe(CHANCES - 1);
    expect(son(mt, 'h').respawn).toBeCloseTo(left - 30 * SIM_DT, 5);
  });
  it('the nightmare runs 15% faster than a running dreamer, sneaking or not', () => {
    const mt = trio(), b = put(mt, 'g2', lane(mt.map)), z0 = b.z;
    drive(mt, 'g2', { mz: 1, sneak: true }, 60);
    expect(z0 - b.z).toBeCloseTo(SP_RUN * PES_SPEED, 1);
  });
});

const pes = (mt: Match) => mt.players.get('g2')!.pes!;
/** a nightmare at `at`, a dreamer `d` m ahead of it (toward -z) */
const face = (mt: Match, d: number) => { const at = lane(mt.map), n = put(mt, 'g2', at); n.yaw = 0; const h = put(mt, 'h', { x: at.x, z: at.z - d }); return { n, h }; };
/** a floor cell with a one-cell wall to the north and floor beyond it, both standable */
const acrossWall = (m: Match['map']) => {
  for (let cz = 3; cz < W - 1; cz++) for (let cx = 1; cx < W - 1; cx++) {
    if (m.cells[0][idx(cx, cz)] !== FLOOR || m.cells[0][idx(cx, cz - 1)] === FLOOR || m.ramp[idx(cx, cz - 1)] || m.cells[0][idx(cx, cz - 2)] !== FLOOR) continue;
    const a = { x: cx + 0.5, y: 0, z: cz + 0.35, yaw: 0, vault: null, moving: false, running: false, sneaking: false }, b = { ...a, z: cz - 1 - 0.35 };
    if (canStand(m, a, a.x, a.z) && canStand(m, b, b.x, b.z) && m.block[0][idx(cx, cz)] === B_NONE && m.block[0][idx(cx, cz - 2)] === B_NONE) return { a, b };
  }
  throw new Error('no wall');
};

describe('Match: dificuldade Pesadelo', () => {
  const dif = (d?: 'normal' | 'pesadelo', kind?: 'zelador') => new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo', ...(kind ? { kind } : {}) }], d ? { dificuldade: d } : {});
  it('normal é o padrão', () => { expect(trio().dificuldade).toBe('normal'); expect(dif('pesadelo').dificuldade).toBe('pesadelo'); });
  it('um golpe do Carniceiro derruba o sonhador de uma vez', () => {
    const mt = dif('pesadelo'); face(mt, 1.2);
    drive(mt, 'g2', { fire: true }, 2); drive(mt, 'g2', {}, 1);
    expect(son(mt, 'h').hp).toBe(0); expect(son(mt, 'h').life).toBe('morto');
  });
  it('o golpe do Zelador também', () => {
    const mt = dif('pesadelo', 'zelador'); face(mt, 1.2);
    drive(mt, 'g2', { fire: true }, 2); drive(mt, 'g2', {}, 1);
    expect(son(mt, 'h').life).toBe('morto');
  });
  it('a maioria das luzes apagada, igual no anfitrião e no convidado (o mesmo mapa)', () => {
    const n = dif(), p = dif('pesadelo'), q = dif('pesadelo'), on = (m: Match) => m.map.lamps.map((l) => l.power > 0);
    expect(on(n).every(Boolean)).toBe(true);
    expect(on(p).filter(Boolean).length / p.map.lamps.length).toBeLessThan(0.4);
    expect(on(p)).toEqual(on(q));
  });
});

describe('Match: o pesadelo', () => {
  it('a click hits a dreamer in front within 1.8 m and takes one bar; then a 2.7 s pause', () => {
    const mt = trio(); face(mt, 1.2);
    drive(mt, 'g2', { fire: true }, 2); drive(mt, 'g2', {}, 1);
    expect(son(mt, 'h').hp).toBe(SON_HP - 1);
    drive(mt, 'g2', {}, Math.round((SWING_TIME + PAUSE_HIT - 0.2) / SIM_DT));
    expect(pes(mt).attack).toBe('pausa');
    drive(mt, 'g2', {}, Math.round(0.4 / SIM_DT));
    expect(pes(mt).attack).toBe('pronto');
  });
  it('a miss pauses 1.5 s', () => {
    const mt = trio(); face(mt, 3);
    drive(mt, 'g2', { fire: true }, 2); drive(mt, 'g2', {}, 1);
    expect(son(mt, 'h').hp).toBe(SON_HP);
    drive(mt, 'g2', {}, Math.round((SWING_TIME + PAUSE_MISS + 0.2) / SIM_DT));
    expect(pes(mt).attack).toBe('pronto');
  });
  it('holding the button lunges at 1.5x for at most 0.6 s and swings at the end', () => {
    const mt = trio(), { n } = face(mt, 5.4), z0 = n.z;
    drive(mt, 'g2', { fire: true }, Math.round((HOLD_LUNGE + LUNGE_MAX + 0.3) / SIM_DT));
    expect(z0 - n.z).toBeCloseTo(SP_RUN * PES_SPEED * LUNGE_MUL * LUNGE_MAX, 0);
    expect(['golpe', 'pausa']).toContain(pes(mt).attack);
    expect(son(mt, 'h').hp).toBe(SON_HP - 1);
  });
  it('a lunge into a wall ends in a missed swing', () => {
    const mt = trio(), { a } = acrossWall(mt.map), n = put(mt, 'g2', { x: a.x, z: a.z + 0.6 }); n.yaw = 0;
    put(mt, 'h', lane(mt.map));
    drive(mt, 'g2', { fire: true }, Math.round((HOLD_LUNGE + 0.25) / SIM_DT));
    expect(['golpe', 'pausa']).toContain(pes(mt).attack);
    drive(mt, 'g2', { fire: true }, Math.round((SWING_TIME + PAUSE_MISS + 0.1) / SIM_DT));
    expect(pes(mt).attack).not.toBe('pausa');
  });
  it('no hit through a wall', () => {
    const mt = trio(), { a, b } = acrossWall(mt.map), n = put(mt, 'g2', a); n.yaw = 0; put(mt, 'h', b);
    drive(mt, 'g2', { fire: true }, 2); drive(mt, 'g2', {}, 1);
    expect(son(mt, 'h').hp).toBe(SON_HP);
  });
  it('space at a fallen pallet breaks it; at a window vaults it in 1.7 s', () => {
    const mt = trio(), pl = mt.map.pallets.find((x) => x.level === 0)!, [cx, cz] = pl.cells[pl.cells.length > 1 ? 1 : 0];
    mt.dropPallet(pl);
    const spots = pl.alongX ? [{ x: cx + 0.5, z: cz + 1.5, yaw: 0 }, { x: cx + 0.5, z: cz - 0.5, yaw: Math.PI }] : [{ x: cx + 1.5, z: cz + 0.5, yaw: Math.PI / 2 }, { x: cx - 0.5, z: cz + 0.5, yaw: -Math.PI / 2 }];
    const s = spots.find((q) => canStand(mt.map, { ...mt.players.get('g2')!.body, y: 0 }, q.x, q.z))!;
    const n = put(mt, 'g2', s); n.yaw = s.yaw;
    drive(mt, 'g2', { skillPressed: true }, 1);
    drive(mt, 'g2', { mz: 1 }, Math.round((PES_BREAK - 0.2) / SIM_DT));
    expect(pl.state).toBe('down');
    expect(Math.hypot(n.x - s.x, n.z - s.z)).toBeLessThan(0.01); // still while breaking
    drive(mt, 'g2', {}, Math.round(0.4 / SIM_DT));
    expect(pl.state).toBe('broken');

    const w = mt.map.windows.find((x) => x.level === 0)!, m = put(mt, 'g2', w.passX ? { x: w.cx - 0.5, z: w.cz + 0.5 } : { x: w.cx + 0.5, z: w.cz - 0.5 });
    m.yaw = w.passX ? -Math.PI / 2 : Math.PI;
    drive(mt, 'g2', { interactPressed: true }, 1);
    expect(m.vault).toBeNull(); // E does nothing for the nightmare
    drive(mt, 'g2', { skillPressed: true }, 1);
    expect(m.vault?.dur).toBe(PES_VAULT);
  });
  it('a pallet dropped on the nightmare stuns it for 2 s', () => {
    const mt = trio(), pl = mt.map.pallets.find((x) => x.level === 0)!, [cx, cz] = pl.cells[0];
    const n = put(mt, 'g2', { x: cx + 0.5, z: cz + 0.5 });
    mt.dropPallet(pl);
    expect(pes(mt).stun).toBeCloseTo(PALLET_STUN);
    expect(canStand(mt.map, n, n.x, n.z)).toBe(true);
    const x0 = n.x, z0 = n.z;
    drive(mt, 'g2', { mz: 1 }, Math.round((PALLET_STUN - 0.2) / SIM_DT));
    expect(Math.hypot(n.x - x0, n.z - z0)).toBeLessThan(0.01);
    drive(mt, 'g2', { mz: 1 }, Math.round(0.5 / SIM_DT));
    expect(pes(mt).stun).toBe(0); expect(modsOf(mt.players.get('g2')!).frozen).toBe(false);
  });
});

/** `id` standing in front of container `c`, looking at it */
const atContainer = (mt: Match, id: string, c: Match['map']['containers'][number]) => {
  const b = mt.players.get(id)!.body;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = c.cx + 0.5 + dx * 0.95, z = c.cz + 0.5 + dz * 0.95;
    if (c.level === 0 && canStand(mt.map, { ...b, y: 0 }, x, z)) { put(mt, id, { x, z }); b.yaw = Math.atan2(dx, dz); return b; }
  }
  return null;
};
const quiet = () => new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }], { skillChecks: false });

describe('Match: o sonhador', () => {
  it('searching a drawer with E gives its key to the searcher only', () => {
    const mt = quiet(), c = mt.map.containers.find((x) => x.loot === 'key' && atContainer(mt, 'h', x))!;
    put(mt, 'g2', lane(mt.map));
    drive(mt, 'h', { interact: true }, Math.round((SEARCH_TIME + 0.2) / SIM_DT));
    expect(c.searched).toBe(true);
    expect(son(mt, 'h').inv.keys).toBe(1); expect(son(mt, 'g1').inv.keys).toBe(0);
    expect(son(mt, 'h').inv.gun.reserve).toBe(START_SHELLS - BARRELS + 1);
  });
  it("healing a teammate takes 4 s per bar with a kit (using the healer's charge) and 8 s without", () => {
    const mt = quiet(), at = lane(mt.map);
    put(mt, 'h', { x: at.x, z: at.z - 1 }); const g = put(mt, 'g1', at); g.yaw = 0;
    son(mt, 'h').hp = 2; son(mt, 'g1').inv.medkit = 4;
    drive(mt, 'g1', { interact: true }, Math.round((HEAL_KIT + 0.1) / SIM_DT));
    expect(son(mt, 'h').hp).toBe(3); expect(son(mt, 'g1').inv.medkit).toBe(3);
    son(mt, 'g1').inv.medkit = 0;
    drive(mt, 'g1', { interact: true }, Math.round((HEAL_KIT + 0.1) / SIM_DT));
    expect(son(mt, 'h').hp).toBe(3);
    drive(mt, 'g1', { interact: true }, Math.round((HEAL_HAND - HEAL_KIT) / SIM_DT));
    expect(son(mt, 'h').hp).toBe(4);
  });
  it('self-heal needs a kit', () => {
    const mt = quiet(); put(mt, 'h', lane(mt.map));
    son(mt, 'h').hp = 2;
    drive(mt, 'h', { heal: true }, Math.round((HEAL_KIT + 0.5) / SIM_DT));
    expect(son(mt, 'h').hp).toBe(2);
    son(mt, 'h').inv.medkit = 4;
    drive(mt, 'h', { heal: true }, Math.round((HEAL_KIT + 0.1) / SIM_DT));
    expect(son(mt, 'h').hp).toBe(3); expect(son(mt, 'h').inv.medkit).toBe(3);
  });
  it('a skill answer for the current check counts; a stale id is ignored; silence is a fail', () => {
    const mt = quiet(), c = mt.map.containers.find((x) => x.loot !== 'key' && atContainer(mt, 'h', x))!;
    drive(mt, 'h', { interact: true }, 60);
    const s = son(mt, 'h'), p0 = s.action!.progress;
    expect(s.action?.kind).toBe('search'); expect(c.searched).toBe(false);
    s.skill = { ...newSkill(rng(1)), id: 8 };
    drive(mt, 'h', { interact: true, skillId: 7, skillOk: true }, 1);
    expect(s.skill?.id).toBe(8);
    drive(mt, 'h', { interact: true, skillId: 8, skillOk: true }, 1);
    expect(s.skill).toBeNull(); expect(s.action!.progress).toBeGreaterThan(p0 + 0.05);
    const p1 = s.action!.progress;
    s.skill = { ...newSkill(rng(1)), id: 9, t: SKILL_TIMEOUT - 0.1 };
    drive(mt, 'h', { interact: true }, Math.round(0.2 / SIM_DT));
    expect(s.skill).toBeNull(); expect(s.action!.progress).toBeLessThan(p1);
    expect(mt.alerts).toHaveLength(1);
  });
  it('a failed check, a fast vault and a dropped pallet raise alerts; a shot does not', () => {
    const mt = quiet(), w = mt.map.windows.find((x) => x.level === 0)!;
    const b = put(mt, 'h', w.passX ? { x: w.cx - 0.5, z: w.cz + 0.5 } : { x: w.cx + 0.5, z: w.cz - 0.5 }); b.yaw = w.passX ? -Math.PI / 2 : Math.PI;
    drive(mt, 'h', { run: true, interactPressed: true }, 1);
    expect(b.vault).not.toBeNull(); expect(mt.alerts).toHaveLength(1);
    drive(mt, 'h', {}, Math.round((ALERT_TIME + 0.1) / SIM_DT));
    expect(mt.alerts).toHaveLength(0);
    const pl = mt.map.pallets.find((x) => x.level === 0)!, [cx, cz] = pl.cells[pl.cells.length > 1 ? 1 : 0];
    const spots = pl.alongX ? [{ x: cx + 0.5, z: cz + 1.4, yaw: 0 }, { x: cx + 0.5, z: cz - 0.4, yaw: Math.PI }] : [{ x: cx + 1.4, z: cz + 0.5, yaw: Math.PI / 2 }, { x: cx - 0.4, z: cz + 0.5, yaw: -Math.PI / 2 }];
    const s = spots.find((q) => canStand(mt.map, { ...b, y: 0 }, q.x, q.z))!;
    put(mt, 'h', s).yaw = s.yaw;
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(pl.state).toBe('down'); expect(mt.alerts).toHaveLength(1);
    mt.drainEvents();
    drive(mt, 'h', { firePressed: true }, 1);
    expect(mt.drainEvents().some((e) => e.type === 'shot')).toBe(true);
    expect(mt.alerts).toHaveLength(1);
  });
  it('friendly fire takes one bar when on and nothing when off', () => {
    for (const ff of [true, false]) {
      const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }], { skillChecks: false, friendlyFire: ff });
      const at = lane(mt.map), h = put(mt, 'h', at); h.yaw = 0; put(mt, 'g1', { x: at.x, z: at.z - 3 });
      drive(mt, 'h', { firePressed: true }, 1);
      expect(son(mt, 'g1').hp).toBe(ff ? SON_HP - 1 : SON_HP);
    }
  });
  it('a shot within 8 m stuns the nightmare', () => {
    const mt = quiet(), at = lane(mt.map), h = put(mt, 'h', at); h.yaw = 0; put(mt, 'g2', { x: at.x, z: at.z - 5 });
    drive(mt, 'h', { firePressed: true }, 1);
    expect(mt.players.get('g2')!.pes!.stun).toBeGreaterThan(SHOT_STUN - 0.05);
  });
  it('dropped keys are picked up with E', () => {
    const mt = quiet(), at = lane(mt.map), h = put(mt, 'h', at); h.yaw = 0;
    mt.dropped.push({ id: 1, x: at.x, y: 0, z: at.z - 1, n: 2 });
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(son(mt, 'h').inv.keys).toBe(2); expect(mt.dropped).toHaveLength(0);
  });
  it('running leaves a scratch every 0.8 m that is gone after 6 s; walking leaves none', () => {
    const mt = quiet(); put(mt, 'h', lane(mt.map));
    drive(mt, 'h', { mz: 1 }, 60);
    expect(mt.scratches).toHaveLength(0);
    drive(mt, 'h', { mz: 1, run: true }, 60);
    expect(mt.scratches.length).toBeGreaterThanOrEqual(Math.floor(SP_RUN / SCRATCH_GAP) - 1);
    expect(mt.scratches.length).toBeLessThanOrEqual(Math.ceil(SP_RUN / SCRATCH_GAP) + 1);
    drive(mt, 'h', {}, Math.round((SCRATCH_LIFE + 0.1) / SIM_DT));
    expect(mt.scratches).toHaveLength(0);
  });
});

/** `id` in front of door k (0 = exit, 1 = exit2), looking at it */
const atDoor = (mt: Match, id: string, k: 0 | 1) => {
  const e = k ? mt.map.exit2! : mt.map.exit, b = put(mt, id, { x: e.x, z: e.z });
  b.yaw = Math.atan2(-(e.cx + 0.5 - e.x), -(e.cz + 0.5 - e.z));
  return b;
};
const crowd = (n: number, opts = {}) => new Match(7, [...Array.from({ length: n }, (_, k) => ({ id: `s${k}`, side: 'sonhador' as const })), { id: 'n', side: 'pesadelo' as const }], { skillChecks: false, ...opts });
const finalKill = (mt: Match, id: string) => { son(mt, id).chances = 0; kill(mt, id); };

describe('Match: portas e fim', () => {
  it('keys from any dreamer at either door add to one counter; the last key opens both and starts 3 minutes', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }], { skillChecks: false, keys: 2 });
    expect(mt.doors).toMatchObject({ keys: 0, need: 2, open: false, timer: null, spikes: false });
    son(mt, 'h').inv.keys = 1; son(mt, 'g1').inv.keys = 1;
    atDoor(mt, 'h', 0); atDoor(mt, 'g1', 1);
    drive(mt, 'h', { interact: true }, Math.round((KEY_DEPOSIT + 0.1) / SIM_DT));
    expect(mt.doors.keys).toBe(1); expect(son(mt, 'h').inv.keys).toBe(0); expect(mt.doors.open).toBe(false);
    drive(mt, 'g1', { interact: true }, Math.round((KEY_DEPOSIT + 0.1) / SIM_DT));
    expect(mt.doors.keys).toBe(2); expect(mt.doors.open).toBe(true);
    expect(mt.doors.timer).toBeGreaterThan(EXIT_WINDOW - 0.2);
  });
  it('a dreamer at an open door escapes', () => {
    const mt = quiet(); put(mt, 'g1', lane(mt.map)); atDoor(mt, 'h', 1);
    mt.doors.open = true; mt.doors.timer = EXIT_WINDOW;
    drive(mt, 'h', {}, 1);
    expect(son(mt, 'h').life).toBe('fugiu'); expect(son(mt, 'g1').life).toBe('vivo');
  });
  it('when the timer ends the doors shut with spikes, the ones inside get aura and any death is final', () => {
    const mt = quiet(); put(mt, 'h', lane(mt.map)); put(mt, 'g1', lane(mt.map));
    kill(mt, 'g1');
    mt.doors.open = true; mt.doors.timer = 0.05;
    drive(mt, 'h', {}, 6);
    expect(mt.doors).toMatchObject({ open: false, spikes: true });
    expect(son(mt, 'h').aura).toBe(true); expect(son(mt, 'g1').aura).toBe(true);
    kill(mt, 'h');
    expect(son(mt, 'h').life).toBe('fora');
    drive(mt, 'g1', {}, Math.round((RESPAWN_TIME + 0.5) / SIM_DT));
    expect(son(mt, 'g1').life).toBe('vivo'); expect(son(mt, 'g1').aura).toBe(true);
  });
  it('the match ends when no dreamer is left inside; the nightmare wins with 3 kills', () => {
    const mt = crowd(4);
    for (const id of ['s0', 's1', 's2']) finalKill(mt, id);
    mt.step();
    expect(mt.result).toBeNull();
    mt.doors.open = true; mt.doors.timer = EXIT_WINDOW; atDoor(mt, 's3', 0); mt.step();
    expect(mt.result).toMatchObject({ nightmareWins: true, kills: 3 });
    expect(mt.result!.dreamers).toEqual([{ id: 's0', outcome: 'caiu' }, { id: 's1', outcome: 'caiu' }, { id: 's2', outcome: 'caiu' }, { id: 's3', outcome: 'fugiu' }]);
    const t = mt.time; mt.step(); expect(mt.time).toBe(t); // nothing moves after the end

    const two = crowd(2);
    finalKill(two, 's0'); two.doors.open = true; atDoor(two, 's1', 0); two.step();
    expect(two.result?.nightmareWins).toBe(false);
    const both = crowd(2);
    finalKill(both, 's0'); finalKill(both, 's1'); both.step();
    expect(both.result?.nightmareWins).toBe(true);
  });
  it('a dreamer who leaves drops their keys and is listed as gone', () => {
    const mt = quiet(), b = put(mt, 'h', lane(mt.map));
    son(mt, 'h').inv.keys = 2;
    mt.remove('h'); mt.step();
    expect(mt.dropped).toEqual([expect.objectContaining({ n: 2, x: b.x, z: b.z })]);
    expect(son(mt, 'h').life).toBe('saiu');
    expect(mt.result).toBeNull();
    expect(mt.snap().players.map((p) => p.id)).not.toContain('h');
    mt.remove('g1'); mt.step();
    expect(mt.result?.dreamers).toEqual([{ id: 'h', outcome: 'saiu' }, { id: 'g1', outcome: 'saiu' }]);
    // who left counts for neither side: no kills, no win for the nightmare
    expect(mt.result?.nightmareWins).toBe(false);
  });
  it('a snap stays small with many scratch marks (one data channel message)', () => {
    const mt = quiet();
    for (let k = 0; k < 128; k++) mt.scratches.push({ x: 10.123456 + k * 0.37, y: 0, z: 20.987654, yaw: 1.23456789 * k, t: (k % 60) / 10 + 0.0123 });
    expect(JSON.stringify(mt.snap()).length).toBeLessThan(6000);
    const back = scratchList(mt.world());
    expect(back).toHaveLength(128);
    expect(back[5].x).toBeCloseTo(10.123456 + 5 * 0.37, 1); expect(back[5].t).toBeCloseTo(0.5123, 1);
  });
  it('if the last nightmare leaves, the dreamers inside escape', () => {
    const mt = quiet(); kill(mt, 'g1');
    mt.remove('g2'); mt.step();
    expect(mt.result).toMatchObject({ nightmareWins: false, dreamers: [{ id: 'h', outcome: 'fugiu' }, { id: 'g1', outcome: 'fugiu' }] });
  });
});

describe('Match 2.2: regras e trancas', () => {
  it('the match map has 12 locks in its containers, and a dreamer can carry them', () => {
    const mt = trio();
    expect(mt.map.containers.filter((c) => c.loot === 'lock')).toHaveLength(12);
    expect(mt.players.get('h')!.son!.inv.locks).toBe(0);
  });
  it('the lockers go in the world state (free, locked, lock broken) and come back on a guest map', () => {
    const mt = trio(), other = trio();
    mt.map.lockers[0].locked = true; mt.map.lockers[0].lockUsed = true;
    mt.map.lockers[1].lockUsed = true;
    const w = mt.world();
    expect(w.lockers.slice(0, 3)).toBe('120');
    expect(w.lockers).toHaveLength(mt.map.lockers.length);
    applyWorld(other.map, w);
    expect(other.map.lockers.slice(0, 3).map((l) => [l.locked, l.lockUsed])).toEqual([[true, true], [false, true], [false, false]]);
  });
  it('the nightmare and the dreamer start with the power and hiding free', () => {
    const mt = trio();
    expect(mt.players.get('g2')!.pes!.power).toEqual({ mode: 'livre', locker: -1, t: 0, cooldown: 0, stealth: 0, victim: null });
    expect(mt.players.get('h')!.son!.hide).toBeNull();
  });
});

/** A free locker on the ground floor whose front cell a body can stand on; the body there, facing it. */
const atLocker = (mt: Match, id: string, skip = 0) => {
  const ok = mt.map.lockers.filter((l) => l.level === 0 && canStand(mt.map, { x: 0, y: 0, z: 0, r: 0.3 } as never, l.cx + 0.5 + l.dx, l.cz + 0.5 + l.dz));
  const l = ok[skip];
  const b = put(mt, id, { x: l.cx + 0.5 + l.dx, z: l.cz + 0.5 + l.dz }); b.yaw = Math.atan2(l.dx, l.dz);
  return l;
};
const S = (secs: number) => Math.ceil(secs / SIM_DT) + 1;

describe('Match 2.2: sonhador nos armários', () => {
  it('E on a locker hides: getting in, inside, then E again gets out', () => {
    const mt = quiet(), l = atLocker(mt, 'h');
    drive(mt, 'h', {}, 1);
    expect(mt.promptOf('h')).toBe('[E] Esconder-se');
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(son(mt, 'h').hide).toMatchObject({ mode: 'entrando', locker: l.id });
    expect(modsOf(mt.players.get('h')!).frozen).toBe(true);
    drive(mt, 'h', {}, S(HIDE_TIME));
    expect(son(mt, 'h').hide?.mode).toBe('dentro');
    expect(mt.promptOf('h')).toBeNull();
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(son(mt, 'h').hide?.mode).toBe('saindo');
    drive(mt, 'h', {}, S(HIDE_TIME));
    expect(son(mt, 'h').hide).toBeNull();
    expect(modsOf(mt.players.get('h')!).frozen).toBe(false);
  });
  it('inside for more than 10 s: exposed, once, with an event for the dreamer', () => {
    const mt = quiet(); atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1); drive(mt, 'h', {}, S(HIDE_TIME));
    mt.drainEvents();
    drive(mt, 'h', {}, S(EXPOSE_TIME - 0.2));
    expect(mt.drainEvents().some((e) => e.type === 'exposed')).toBe(false);
    drive(mt, 'h', {}, S(0.4));
    expect(mt.drainEvents().filter((e) => e.type === 'exposed')).toEqual([expect.objectContaining({ kind: 'h' })]);
    drive(mt, 'h', {}, S(1));
    expect(mt.drainEvents().some((e) => e.type === 'exposed')).toBe(false);
  });
  it('one body per locker: a second dreamer cannot get in', () => {
    const mt = quiet(), l = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1);
    atLocker(mt, 'g1'); drive(mt, 'g1', {}, 1);
    expect(mt.promptOf('g1')).toBe('Armário ocupado');
    drive(mt, 'g1', { interactPressed: true }, 1);
    expect(son(mt, 'g1').hide).toBeNull();
    expect(son(mt, 'h').hide?.locker).toBe(l.id);
  });
  it('a locked locker: nobody hides in it', () => {
    const mt = quiet(), l = atLocker(mt, 'h'); l.locked = true; l.lockUsed = true;
    drive(mt, 'h', {}, 1);
    expect(mt.promptOf('h')).toBe('Armário trancado');
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(son(mt, 'h').hide).toBeNull();
  });
  it('a dreamer with a lock locks a free locker holding Q', () => {
    const mt = quiet(), l = atLocker(mt, 'h'); son(mt, 'h').inv.locks = 1;
    drive(mt, 'h', {}, 1);
    expect(mt.promptOf('h')).toBe('[E] Esconder-se · segure [Q] para trancar');
    drive(mt, 'h', { heal: true }, S(LOCK_TIME));
    expect(l.locked).toBe(true); expect(l.lockUsed).toBe(true); expect(son(mt, 'h').inv.locks).toBe(0);
    expect(mt.drainEvents().some((e) => e.type === 'lockPlace')).toBe(true);
  });
  it('hidden: no blow reaches, no gun, not a teammate to heal', () => {
    const mt = quiet(), l = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1); drive(mt, 'h', {}, S(HIDE_TIME));
    const hb = mt.players.get('h')!.body, nb = put(mt, 'g2', { x: hb.x + l.dx * 0.9, z: hb.z + l.dz * 0.9 });
    nb.yaw = Math.atan2(l.dx, l.dz);
    son(mt, 'h').hp = 3;
    drive(mt, 'g2', { fire: true }, 1); drive(mt, 'g2', {}, 2);
    expect(son(mt, 'h').hp).toBe(3);
    const shells = son(mt, 'h').inv.gun.loaded;
    drive(mt, 'h', { firePressed: true }, 1);
    expect(son(mt, 'h').inv.gun.loaded).toBe(shells);
  });
  it('dying or leaving clears the hiding', () => {
    const mt = quiet(); atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1);
    kill(mt, 'h');
    expect(son(mt, 'h').hide).toBeNull();
    atLocker(mt, 'g1'); drive(mt, 'g1', { interactPressed: true }, 1);
    mt.remove('g1');
    expect(son(mt, 'g1').hide).toBeNull();
  });
});

const pw = (mt: Match, id = 'g2') => mt.players.get(id)!.pes!.power;
/** the nightmare (g2) far from everyone, teleporting to locker \`to\` and arriving */
const teleport = (mt: Match, to: number, id = 'g2') => { drive(mt, id, { aim: to, firePressed: true }, 1); drive(mt, id, {}, S(TELEPORT_TIME)); };
const freeLockers = (mt: Match) => mt.map.lockers.filter((l) => l.level === 0);

describe('Match 2.2: o poder do pesadelo', () => {
  it('aim and click: gone for 1.5 s, then inside the locker (it shakes); no recharge until it leaves', () => {
    const mt = quiet(), L = freeLockers(mt)[0];
    drive(mt, 'g2', { aim: L.id, firePressed: true }, 1);
    expect(pw(mt)).toMatchObject({ mode: 'teleporte', locker: L.id });
    expect(mt.drainEvents().some((e) => e.type === 'teleportOut')).toBe(true);
    expect(modsOf(mt.players.get('g2')!).frozen).toBe(true);
    drive(mt, 'g2', {}, S(TELEPORT_TIME - 0.1) - 2);
    expect(pw(mt).mode).toBe('teleporte');
    drive(mt, 'g2', {}, S(0.2));
    expect(pw(mt).mode).toBe('armario');
    const b = mt.players.get('g2')!.body, f = mt.lockerFront(L.id);
    expect([b.x, b.z]).toEqual([f.x, f.z]);
    expect(mt.drainEvents().some((e) => e.type === 'lockerShake' && e.id === L.id)).toBe(true);
    expect(pw(mt).cooldown).toBe(0);
    expect(mt.lockerHolder(L.id)).toBe('pesadelo');
    drive(mt, 'g2', {}, 60);
    expect(pw(mt).t).toBeGreaterThanOrEqual(1 - 1e-9);
  });
  it('Space gets out: the recharge and the 6 quiet seconds start; no teleport while recharging', () => {
    const mt = quiet(), [A, B] = freeLockers(mt);
    teleport(mt, A.id);
    drive(mt, 'g2', { skillPressed: true }, 1);
    expect(pw(mt).mode).toBe('saindo');
    drive(mt, 'g2', {}, S(LOCKER_EXIT));
    expect(pw(mt)).toMatchObject({ mode: 'livre', locker: -1 });
    expect(pw(mt).cooldown).toBeCloseTo(POWER_CD, 0); expect(pw(mt).stealth).toBeCloseTo(STEALTH_TIME, 0);
    expect(mt.drainEvents().some((e) => e.type === 'lockerBurst')).toBe(true);
    drive(mt, 'g2', { aim: B.id, firePressed: true }, 1);
    expect(pw(mt).mode).toBe('livre');
    drive(mt, 'g2', {}, S(POWER_CD));
    expect(pw(mt).cooldown).toBe(0); expect(pw(mt).stealth).toBe(0);
    drive(mt, 'g2', { aim: B.id, firePressed: true }, 1);
    expect(pw(mt).mode).toBe('teleporte');
  });
  it('from inside, another locker with no recharge', () => {
    const mt = quiet(), [A, B] = freeLockers(mt);
    teleport(mt, A.id);
    drive(mt, 'g2', { aim: B.id, firePressed: true }, 1);
    expect(pw(mt)).toMatchObject({ mode: 'teleporte', locker: B.id });
    drive(mt, 'g2', {}, S(TELEPORT_TIME));
    expect(pw(mt)).toMatchObject({ mode: 'armario', locker: B.id });
  });
  it('a locked locker: getting out takes 2.5 s more and breaks the lock', () => {
    const mt = quiet(), L = freeLockers(mt)[0]; L.locked = true; L.lockUsed = true;
    teleport(mt, L.id); mt.drainEvents();
    drive(mt, 'g2', { skillPressed: true }, 1);
    expect(mt.drainEvents().some((e) => e.type === 'lockStruggle')).toBe(true);
    drive(mt, 'g2', {}, S(LOCKER_EXIT + LOCK_DELAY - 0.2));
    expect(pw(mt).mode).toBe('saindo');
    drive(mt, 'g2', {}, S(0.4));
    expect(pw(mt).mode).toBe('livre');
    expect(L.locked).toBe(false); expect(L.lockUsed).toBe(true);
    expect(mt.drainEvents().some((e) => e.type === 'lockBreak')).toBe(true);
  });
  it('no teleport while stunned, swinging, breaking a barricade or in the pause', () => {
    const L = freeLockers(quiet())[0];
    for (const set of [(p: NonNullable<ReturnType<typeof pes>>) => { p.stun = 1; }, (p: NonNullable<ReturnType<typeof pes>>) => { p.attack = 'golpe'; }, (p: NonNullable<ReturnType<typeof pes>>) => { p.attack = 'pausa'; p.pause = 2; }, (p: NonNullable<ReturnType<typeof pes>>) => { p.breaking = { id: 0, t: 0 }; }]) {
      const mt = quiet(); set(pes(mt)!);
      drive(mt, 'g2', { aim: L.id, firePressed: true }, 1);
      expect(pw(mt).mode).toBe('livre');
    }
  });
  it('one nightmare per locker', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }, { id: 'g3', side: 'pesadelo' }], { skillChecks: false }), L = freeLockers(mt)[0];
    drive(mt, 'g2', { aim: L.id, firePressed: true }, 1);
    drive(mt, 'g3', { aim: L.id, firePressed: true }, 1);
    expect(pw(mt, 'g3').mode).toBe('livre');
  });
  it('a teleport into a dreamer\'s locker: thrown out, three blows, dead, a chance lost', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1); drive(mt, 'h', {}, S(HIDE_TIME));
    mt.drainEvents();
    teleport(mt, L.id);
    expect(pw(mt)).toMatchObject({ mode: 'matando', victim: 'h' });
    expect(son(mt, 'h').hide).toBeNull();
    expect(modsOf(mt.players.get('h')!).frozen).toBe(true);
    drive(mt, 'g2', {}, S(KILL_TIME));
    const ev = mt.drainEvents();
    expect(ev.filter((e) => e.type === 'hit' && e.kind === 'h')).toHaveLength(3);
    expect(son(mt, 'h').life).toBe('morto'); expect(son(mt, 'h').chances).toBe(2);
    expect(pw(mt)).toMatchObject({ mode: 'livre', victim: null });
    expect(pes(mt)!.attack).toBe('pausa');
    expect(pw(mt).cooldown).toBeGreaterThan(POWER_CD - 1);
  });
  it('after the spikes the capture is final', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    mt.doors.spikes = true;
    drive(mt, 'h', { interactPressed: true }, 1);
    teleport(mt, L.id); drive(mt, 'g2', {}, S(KILL_TIME));
    expect(son(mt, 'h').life).toBe('fora');
  });
  it('E on a locker up close opens it: whoever hides there is caught', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1); drive(mt, 'h', {}, S(HIDE_TIME));
    const f = mt.lockerFront(L.id), nb = put(mt, 'g2', { x: f.x + L.dx * 0.6, z: f.z + L.dz * 0.6 }); nb.yaw = Math.atan2(L.dx, L.dz);
    drive(mt, 'g2', { interactPressed: true }, 1);
    expect(pw(mt).mode).toBe('abrindo');
    drive(mt, 'g2', {}, S(OPEN_TIME));
    expect(pw(mt)).toMatchObject({ mode: 'matando', victim: 'h' });
  });
  it('opening an empty locker: nothing, the nightmare goes on', () => {
    const mt = quiet(), L = freeLockers(mt)[0], f = mt.lockerFront(L.id);
    const nb = put(mt, 'g2', f); nb.yaw = Math.atan2(L.dx, L.dz);
    drive(mt, 'g2', { interactPressed: true }, 1); drive(mt, 'g2', {}, S(OPEN_TIME));
    expect(pw(mt).mode).toBe('livre'); expect(pw(mt).cooldown).toBe(0);
  });
  it('a dreamer getting into the nightmare\'s locker is caught', () => {
    const mt = quiet(), L = freeLockers(mt)[0];
    teleport(mt, L.id);
    const f = mt.lockerFront(L.id), b = put(mt, 'h', f); b.yaw = Math.atan2(L.dx, L.dz);
    drive(mt, 'h', {}, 1); drive(mt, 'h', { interactPressed: true }, 1);
    expect(pw(mt)).toMatchObject({ mode: 'matando', victim: 'h' });
  });
  it('leaving frees the locker and the killer', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1);
    teleport(mt, L.id);
    mt.remove('h'); drive(mt, 'g2', {}, 2);
    expect(pw(mt).mode).toBe('livre');
    const M = freeLockers(mt)[1]; teleport(mt, M.id);
    expect(mt.lockerHolder(M.id)).toBe('pesadelo');
    mt.remove('g2');
    expect(mt.lockerHolder(M.id)).toBeNull();
  });
  it('a shot does not reach a nightmare in a locker', () => {
    const mt = quiet(), L = freeLockers(mt)[0];
    teleport(mt, L.id);
    const f = mt.lockerFront(L.id), b = put(mt, 'h', { x: f.x + L.dx * 2, z: f.z + L.dz * 2 }); b.yaw = Math.atan2(L.dx, L.dz);
    drive(mt, 'h', { firePressed: true }, 1);
    expect(pes(mt)!.stun).toBe(0);
  });
});

describe('Match 2.2: na rede', () => {
  const sp = (mt: Match, id: string) => mt.snap().players.find((p) => p.id === id)!;
  it('a hiding dreamer: the snap says how, where and whether exposed, and frozen', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1);
    expect(sp(mt, 'h').son!.hide).toEqual({ mode: 'entrando', locker: L.id, exposed: false });
    expect(sp(mt, 'h').frozen).toBe(true);
    drive(mt, 'h', {}, S(HIDE_TIME + EXPOSE_TIME));
    expect(sp(mt, 'h').son!.hide).toEqual({ mode: 'dentro', locker: L.id, exposed: true });
    expect(sp(mt, 'h').son!.caught).toBe(false);
  });
  it("the nightmare's power in the snap, and the victim held", () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    expect(sp(mt, 'g2').pes!.power).toEqual({ mode: 'livre', locker: -1, t: 0, cooldown: 0, stealth: 0 });
    drive(mt, 'h', { interactPressed: true }, 1);
    drive(mt, 'g2', { aim: L.id, firePressed: true }, 1);
    expect(sp(mt, 'g2').pes!.power).toMatchObject({ mode: 'teleporte', locker: L.id });
    expect(sp(mt, 'g2').frozen).toBe(true);
    drive(mt, 'g2', {}, S(TELEPORT_TIME));
    expect(sp(mt, 'g2').pes!.power.mode).toBe('matando');
    expect(sp(mt, 'h').son!.caught).toBe(true); expect(sp(mt, 'h').son!.hide).toBeNull(); expect(sp(mt, 'h').frozen).toBe(true);
  });
});

describe('Match 2.2: revisão final', () => {
  it('friendly fire does not reach a hidden dreamer', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1); drive(mt, 'h', {}, S(HIDE_TIME));
    const f = mt.lockerFront(L.id), b = put(mt, 'g1', { x: f.x + L.dx * 2, z: f.z + L.dz * 2 }); b.yaw = Math.atan2(L.dx, L.dz);
    mt.drainEvents();
    drive(mt, 'g1', { firePressed: true }, 1);
    expect(mt.drainEvents().some((e) => e.type === 'shot')).toBe(true);
    expect(son(mt, 'h').hp).toBe(SON_HP);
  });
  it('a caught dreamer cannot shoot or hide again during the capture', () => {
    const mt = quiet(), L = atLocker(mt, 'h');
    drive(mt, 'h', { interactPressed: true }, 1);
    teleport(mt, L.id); mt.drainEvents();
    drive(mt, 'h', { firePressed: true }, 1); drive(mt, 'h', { interactPressed: true }, 1);
    expect(mt.drainEvents().some((e) => e.type === 'shot' || e.type === 'hideIn')).toBe(false);
    expect(son(mt, 'h').hide).toBeNull();
  });
  it('opening a locker is heard where the locker is', () => {
    const mt = quiet(), L = freeLockers(mt)[0], f = mt.lockerFront(L.id);
    const nb = put(mt, 'g2', f); nb.yaw = Math.atan2(L.dx, L.dz); mt.drainEvents();
    drive(mt, 'g2', { interactPressed: true }, 1);
    expect(mt.drainEvents().find((e) => e.type === 'lockerOpen')).toMatchObject({ x: L.cx + 0.5, z: L.cz + 0.5 });
  });
});

const wild = () => new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g1', side: 'sonhador' }, { id: 'g2', side: 'pesadelo' }], { skillChecks: false, enemies: true });
/** Puts dreamer id d metres from (x,y,z) on open floor in sight, facing it. */
const nearAt = (mt: Match, id: string, at: { x: number; y: number; z: number }, d: number) => {
  const b = mt.players.get(id)!.body;
  for (let k = 0; k < 16; k++) {
    const ang = (k / 16) * Math.PI * 2, x = at.x + Math.sin(ang) * d, z = at.z + Math.cos(ang) * d;
    let ok = true; for (let s = 0; s <= 10; s++) { const f = s / 10; if (surface(mt.map, at.x + (x - at.x) * f, at.z + (z - at.z) * f, at.y) === null) ok = false; }
    if (ok && mt.nav.los({ x, y: at.y, z }, at)) { Object.assign(b, { x, y: at.y, z, yaw: Math.atan2(x - at.x, z - at.z) }); return b; }
  }
  throw new Error('sem lugar livre');
};
const oneTwisted = (mt: Match) => { const tw = mt.twisted!.list, e = tw[0]; for (const o of tw) if (o !== e) { o.state = 'down'; o.t = -1e9; } return e; };
const oneHand = (mt: Match) => { const hs = mt.hands!.list, h = hs[0]; for (const o of hs) if (o !== h) { o.state = 'gone'; o.t = -1e9; } return h; };

describe('Match 2.3: os inimigos da escola', () => {
  it('off unless asked: no hands, no twisted', () => {
    const mt = quiet();
    expect(mt.hands).toBeNull(); expect(mt.twisted).toBeNull();
    expect(wild().twisted!.list.length).toBe(8); expect(wild().hands!.list.length).toBe(6);
  });
  it('only living dreamers out in the open are targets', () => {
    const mt = wild();
    expect(mt.targets().map((t) => t.id)).toEqual(['h', 'g1']);
    son(mt, 'h').hide = { mode: 'dentro', locker: 0, t: 0, hidden: 0 }; son(mt, 'g1').caught = true;
    expect(mt.targets()).toEqual([]);
  });
  it('a hand grabs a dreamer walking past: held still, the nightmares see an alert', () => {
    const mt = wild(); oneTwisted(mt).state = 'down';
    const h = oneHand(mt), at = { x: h.spot.x, y: h.spot.level * 3, z: h.spot.z };
    const b = nearAt(mt, 'h', at, 0.5);
    drive(mt, 'h', { mx: 1 }, 1);
    expect(son(mt, 'h').held).toBeGreaterThan(0.9);
    expect(mt.alerts.length).toBeGreaterThan(0);
    expect(modsOf(mt.players.get('h')!).frozen).toBe(true);
    const x = b.x, z = b.z;
    drive(mt, 'h', { mz: 1 }, 30);
    expect([b.x, b.z]).toEqual([x, z]);
    drive(mt, 'h', {}, 60);
    expect(son(mt, 'h').held).toBe(0);
  });
  it("a twisted's lunge takes one bar", () => {
    const mt = wild(); oneHand(mt).state = 'gone';
    const e = oneTwisted(mt); nearAt(mt, 'h', e, 2);
    drive(mt, 'h', {}, 180);
    expect(son(mt, 'h').hp).toBe(SON_HP - 1);
  });
  it('a dreamer leaving while held lets the hand go', () => {
    const mt = wild(); oneTwisted(mt).state = 'down';
    const h = oneHand(mt); nearAt(mt, 'h', { x: h.spot.x, y: h.spot.level * 3, z: h.spot.z }, 0.5);
    drive(mt, 'h', { mx: 1 }, 1);
    expect(h.state).toBe('grab');
    mt.remove('h'); drive(mt, 'g2', {}, 2);
    expect(h.state).toBe('retract');
  });
  it('a shot hurts a twisted', () => {
    const mt = wild(); oneHand(mt).state = 'gone';
    const e = oneTwisted(mt), b = nearAt(mt, 'h', e, 3); b.yaw = Math.atan2(b.x - e.x, b.z - e.z);
    drive(mt, 'h', { firePressed: true }, 1);
    expect(e.hp).toBeLessThan(TWISTED_HP);
  });
});

describe('Match 2.3: os inimigos na rede', () => {
  it('the world carries every twisted and hand, and reads back the same', () => {
    const mt = wild(), e = mt.twisted!.list[2], h = mt.hands!.list[1];
    e.state = 'chase'; e.t = 1.234; h.state = 'emerging';
    const w = mt.world(), tl = twistedList(w), hl = handList(w);
    expect(tl).toHaveLength(8); expect(hl).toHaveLength(6);
    expect(tl[2]).toMatchObject({ id: 2, state: 'chase', x: expect.closeTo(e.x, 2), z: expect.closeTo(e.z, 2), y: expect.closeTo(e.y, 1), t: expect.closeTo(1.23, 2) });
    expect(hl[1]).toMatchObject({ id: 1, state: 'emerging', spot: { level: h.spot.level, mount: h.spot.mount, nx: h.spot.nx, nz: h.spot.nz, x: expect.closeTo(h.spot.x, 2), z: expect.closeTo(h.spot.z, 2) } });
  });
  it('with the enemies off the lists are empty', () => {
    const w = quiet().world();
    expect(twistedList(w)).toEqual([]); expect(handList(w)).toEqual([]);
  });
  it('a held dreamer: the snap says so, and frozen', () => {
    const mt = wild(); son(mt, 'h').held = 1;
    const sp = mt.snap().players.find((p) => p.id === 'h')!;
    expect(sp.son!.held).toBe(1); expect(sp.frozen).toBe(true);
  });
});

describe('Match 2.3: revisão final', () => {
  it('only loud noises wake a twisted, as in the one-player game (glass 28, a failed check 40), not a vault or a barricade', () => {
    const mt = wild(), e = oneTwisted(mt);
    mt.alert(e.x + 3, e.y, e.z);
    drive(mt, 'g2', {}, 1);
    expect(e.state).toBe('asleep');
    mt.alert(e.x + 3, e.y, e.z, 28);
    drive(mt, 'g2', {}, 1);
    expect(e.state).not.toBe('asleep');
  });
});

describe('partida: o tamanho da escola', () => {
  /** the school with the whole upper floor closed in pequeno (the Carniceiro moved down) */
  const def = (): LayoutDef => ({ ...ESCOLA, monsterSpawn: { level: 0, x: 18.5, z: 30.5 }, closed: { pequeno: [{ level: 1, x0: 0, z0: 0, x1: W - 1, z1: W - 1 }] } });
  const ms = [{ id: 'h', side: 'sonhador' as const }, { id: 'n', side: 'pesadelo' as const }];
  it('monta o tamanho pedido', () => {
    const mt = new Match(4, ms, { size: 'pequeno', layout: def() });
    expect(mt.size).toBe('pequeno');
    expect(mt.map.ramps).toEqual([]);
    expect(mt.map.cells[1].some((c) => c === FLOOR)).toBe(false);
  });
  it('sem tamanho é a escola grande', () => {
    const mt = new Match(4, ms, { layout: def() });
    expect(mt.size).toBe('grande');
    expect(mt.map.ramps.length).toBe(ESCOLA.ramps.length);
  });
});
