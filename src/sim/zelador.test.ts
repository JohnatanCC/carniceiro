import { describe, it, expect } from 'vitest';
import { canStand, SP_RUN } from './body';
import { noInput, type Input } from './game';
import { Match, SIM_DT, modsOf, applyWorld } from './match';
import { buildMap } from './map';
import { lane } from './testLane';
import { PES_SPEED, SON_HP, HOLD_LUNGE } from './mrules';
import { ZEL_SPEED, ZEL_DRAG, WIRE_LIFE, WIRE_MAX, WIRE_SLOW, WIRE_SLOW_TIME, WIRE_GAP, BURST_STEP, BURST_CHARGES, BURST_GAP, BURST_RECHARGE, FENCE_W, FENCE_LIFE, wireList, fenceList } from './zelador';

const duo = () => new Match(7, [{ id: 's', side: 'sonhador' }, { id: 'z', side: 'pesadelo', kind: 'zelador' }]);
/** runs `secs` with each player holding the given input (presses only on the first step) */
const run = (mt: Match, secs: number, inp: Record<string, Partial<Input>> = {}) => {
  const n = Math.round(secs / SIM_DT);
  for (let k = 0; k < n; k++) {
    for (const p of mt.players.values()) {
      const i = { ...noInput(), yaw: p.body.yaw, ...inp[p.id] };
      if (k > 0) { i.firePressed = false; i.interactPressed = false; i.skillPressed = false; }
      mt.push(p.id, p.qseq + 1, [i]);
    }
    mt.step();
  }
};
/** the Zelador at the start of the lane looking down it (−z), the dreamer far behind him */
const setup = () => {
  const mt = duo(), at = lane(mt.map), z = mt.players.get('z')!, s = mt.players.get('s')!;
  Object.assign(z.body, { x: at.x, z: at.z, y: 0, yaw: 0 }); Object.assign(s.body, { x: at.x, z: at.z + 0.9, y: 0, yaw: 0 });
  return { mt, at, z, s, cx: Math.floor(at.x), cz: Math.floor(at.z) };
};
const DOWN = { heal: true }, WALK = { mz: 1 };

describe('O Zelador: andar e arrastar a espada', () => {
  it('o tipo vai no estado e na foto; o Carniceiro continua o padrão', () => {
    const mt = new Match(7, [{ id: 's', side: 'sonhador' }, { id: 'c', side: 'pesadelo' }, { id: 'z', side: 'pesadelo', kind: 'zelador' }]);
    expect(mt.players.get('c')!.pes!.kind).toBe('carniceiro'); expect(mt.players.get('z')!.pes!.kind).toBe('zelador');
    const snap = mt.snap().players;
    expect(snap.find((p) => p.id === 'z')!.pes!.kind).toBe('zelador'); expect(snap.find((p) => p.id === 'z')!.pes!.wire).toEqual({ down: false, charges: BURST_CHARGES, gap: 0, recharge: 0 });
    expect(snap.find((p) => p.id === 'c')!.pes!.kind).toBe('carniceiro'); expect(snap.find((p) => p.id === 'c')!.pes!.wire).toBeUndefined();
  });
  it('anda um pouco mais devagar que o Carniceiro, e mais devagar ainda com a espada no chão', () => {
    expect(ZEL_SPEED).toBeLessThan(PES_SPEED); expect(ZEL_DRAG).toBeLessThan(ZEL_SPEED);
    const a = setup(); run(a.mt, 1, { z: WALK }); expect(a.at.z - a.z.body.z).toBeCloseTo(SP_RUN * ZEL_SPEED, 1);
    const b = setup(); run(b.mt, 1, { z: { ...WALK, ...DOWN } }); expect(b.at.z - b.z.body.z).toBeCloseTo(SP_RUN * ZEL_DRAG, 1);
    expect(b.z.pes!.wire!.down).toBe(true); expect(modsOf(b.z).speedMul).toBe(ZEL_DRAG);
  });
  it('com a espada no chão deixa arame em cada quadrado por onde passa; sem ela, nada', () => {
    const a = setup(); run(a.mt, 1, { z: WALK }); expect(a.mt.wires.wires.length).toBe(0);
    const b = setup(); run(b.mt, 1, { z: { ...WALK, ...DOWN } });
    const cells = b.mt.wires.wires.map((w) => `${w.cx},${w.cz}`);
    expect(cells.length).toBeGreaterThanOrEqual(4); expect(new Set(cells).size).toBe(cells.length);
    for (const w of b.mt.wires.wires) { expect(w.cx).toBe(b.cx); expect(w.red).toBe(false); expect(w.level).toBe(0); }
    expect(wireList(b.mt.world()).length).toBe(cells.length);
  });
  it('o arame some depois de 45 s, e o rastro nunca passa de 60 quadrados', () => {
    const { mt } = setup();
    mt.wires.lay(0, 5, 5); run(mt, 1); expect(mt.wires.at(0, 5, 5)).toBeDefined();
    mt.wires.wires[0].t = WIRE_LIFE - 0.5; run(mt, 1); expect(mt.wires.wires.length).toBe(0);
    const open: [number, number][] = [];
    for (let cz = 0; cz < 64 && open.length < WIRE_MAX + 5; cz++) for (let cx = 0; cx < 64 && open.length < WIRE_MAX + 5; cx++) if (mt.wires.lay(0, cx, cz)) open.push([cx, cz]);
    expect(open.length).toBe(WIRE_MAX + 5); expect(mt.wires.wires.length).toBe(WIRE_MAX);
    expect(mt.wires.at(0, ...open[0])).toBeUndefined(); expect(mt.wires.at(0, ...open[WIRE_MAX + 4])).toBeDefined();
  });
  it('o Carniceiro não deixa arame nem tem cargas', () => {
    const mt = new Match(7, [{ id: 's', side: 'sonhador' }, { id: 'z', side: 'pesadelo' }]), at = lane(mt.map), z = mt.players.get('z')!;
    Object.assign(z.body, { x: at.x, z: at.z, y: 0, yaw: 0 });
    run(mt, 1, { z: { ...WALK, ...DOWN } }); expect(mt.wires.wires.length).toBe(0); expect(z.pes!.wire).toBeUndefined(); expect(modsOf(z).speedMul).toBe(PES_SPEED);
  });
});

describe('O Zelador: o rastro nos sonhadores', () => {
  const trail = () => { const t = setup(); for (let k = 1; k <= 5; k++) t.mt.wires.lay(0, t.cx, t.cz - k); Object.assign(t.z.body, { x: t.at.x, z: t.at.z + 0.9 }); Object.assign(t.s.body, { x: t.at.x, z: t.at.z }); return t; };
  it('quem pisa em pé faz barulho, alerta o pesadelo e fica 50% mais lento por 0,6 s', () => {
    const { mt, s } = trail(); const seen: string[] = [];
    for (let k = 0; k < 40 && !s.son!.slow; k++) { run(mt, SIM_DT, { s: WALK }); }
    expect(s.son!.slow).toBeCloseTo(WIRE_SLOW_TIME, 1); expect(modsOf(s).speedMul).toBe(WIRE_SLOW);
    expect(mt.alerts.length).toBe(1); seen.push(...mt.snap().players.map((p) => p.id));
    expect(mt.snap().players.find((p) => p.id === 's')!.speedMul).toBe(WIRE_SLOW);
    run(mt, WIRE_SLOW_TIME + 0.05, {}); expect(s.son!.slow).toBe(0); expect(modsOf(s).speedMul).toBe(1);
  });
  it('só dispara de novo depois de 1 s', () => {
    const { mt, s } = trail(); let hits = 0, was = 0;
    for (let k = 0; k < Math.round((WIRE_GAP + 0.6) / SIM_DT); k++) { run(mt, SIM_DT, { s: WALK }); if (s.son!.slow > was) hits++; was = s.son!.slow; }
    expect(hits).toBe(2);
  });
  it('agachado, passa sem disparar', () => {
    const { mt, s } = trail(); run(mt, 2, { s: { ...WALK, sneak: true } });
    expect(s.son!.slow).toBe(0); expect(mt.alerts.length).toBe(0);
  });
});

describe('O Zelador: a rajada', () => {
  const FIRE = { ...DOWN, firePressed: true, fire: true };
  it('com a espada no chão, o ataque gasta uma carga e o arame vermelho avança um quadrado a cada 0,2 s', () => {
    const { mt, z, cx, cz } = setup();
    run(mt, 0.1, { z: DOWN }); run(mt, SIM_DT, { z: FIRE });
    expect(z.pes!.wire!.charges).toBe(BURST_CHARGES - 1); expect(z.pes!.wire!.gap).toBeCloseTo(BURST_GAP, 1); expect(z.pes!.attack).toBe('pronto');
    expect(mt.wires.at(0, cx, cz - 1)).toBeUndefined();
    run(mt, BURST_STEP, { z: DOWN }); expect(mt.wires.at(0, cx, cz - 1)?.red).toBe(true); expect(mt.wires.at(0, cx, cz - 2)).toBeUndefined();
    run(mt, BURST_STEP * 3, { z: DOWN }); expect(mt.wires.at(0, cx, cz - 4)?.red).toBe(true); expect(mt.wires.at(0, cx, cz - 5)).toBeUndefined();
  });
  it('sem a espada no chão, o botão é o golpe de sempre', () => {
    const { mt, z } = setup(); run(mt, HOLD_LUNGE / 2, { z: { firePressed: true, fire: true } });
    expect(z.pes!.attack).toBe('segurando'); expect(z.pes!.wire!.charges).toBe(BURST_CHARGES); expect(mt.wires.bursts.length).toBe(0);
  });
  it('4 s entre uma rajada e outra; 2 cargas; cada uma volta em 8 s, uma por vez', () => {
    const { mt, z } = setup(), w = z.pes!.wire!;
    run(mt, SIM_DT, { z: FIRE }); expect(w.charges).toBe(1);
    run(mt, BURST_GAP - 0.5, { z: DOWN }); run(mt, SIM_DT, { z: FIRE }); expect(w.charges).toBe(1);
    run(mt, 0.6, { z: DOWN }); run(mt, SIM_DT, { z: FIRE }); expect(w.charges).toBe(0);
    run(mt, 1, { z: DOWN }); run(mt, SIM_DT, { z: FIRE }); expect(w.charges).toBe(0); expect(mt.wires.bursts.length + mt.wires.fences.length).toBeLessThanOrEqual(2);
    // the first charge went at t≈0: it is back 8 s after that; the second one 8 s later
    run(mt, BURST_RECHARGE - (BURST_GAP + 0.1 + 1) - 0.3, {}); expect(w.charges).toBe(0);
    run(mt, 0.5, {}); expect(w.charges).toBe(1);
    run(mt, BURST_RECHARGE - 0.6, {}); expect(w.charges).toBe(1); run(mt, 0.6, {}); expect(w.charges).toBe(2); expect(w.recharge).toBe(0);
  });
  it('quem está no quadrado quando o arame brota perde 1 barra e fica lento', () => {
    const { mt, s, at } = setup(); Object.assign(s.body, { x: at.x, z: at.z - 3 });
    run(mt, SIM_DT, { z: FIRE }); run(mt, BURST_STEP * 2 + 0.05, { z: DOWN }); expect(s.son!.hp).toBe(SON_HP);
    run(mt, BURST_STEP, { z: DOWN }); expect(s.son!.hp).toBe(SON_HP - 1); expect(s.son!.slow).toBeGreaterThan(0);
  });
  it('no fim do trajeto nasce a parede: até 5 quadrados atravessados, bloqueia a passagem e some em 8 s', () => {
    const { mt, cx } = setup();
    run(mt, SIM_DT, { z: FIRE }); run(mt, 14 * BURST_STEP + 0.1, { z: DOWN });
    expect(mt.wires.bursts.length).toBe(0); expect(mt.wires.fences.length).toBe(1);
    const f = mt.wires.fences[0], body = { x: 0, y: 0, z: 0, yaw: 0, vault: null, moving: false, running: false, sneaking: false };
    expect(f.cells.length).toBeGreaterThanOrEqual(1); expect(f.cells.length).toBeLessThanOrEqual(FENCE_W);
    expect(f.cells.some(([x]) => x === cx)).toBe(true); expect(new Set(f.cells.map(([, zz]) => zz)).size).toBe(1);   // across a path that runs along z
    for (const [x, zz] of f.cells) expect(canStand(mt.map, body, x + 0.5, zz + 0.5)).toBe(false);
    expect(fenceList(mt.world()).length).toBe(f.cells.length);
    // a guest's map blocks the same cells, and frees them when the fence goes
    const guest = buildMap(7, undefined, { keys: 3, locks: true, secondExit: true, size: mt.size }); applyWorld(guest, mt.world());
    for (const [x, zz] of f.cells) expect(canStand(guest, body, x + 0.5, zz + 0.5)).toBe(false);
    run(mt, FENCE_LIFE, {}); expect(mt.wires.fences.length).toBe(0); applyWorld(guest, mt.world());
    for (const [x, zz] of f.cells) { expect(canStand(mt.map, body, x + 0.5, zz + 0.5)).toBe(true); expect(canStand(guest, body, x + 0.5, zz + 0.5)).toBe(true); }
  });
  it('a parede nunca fecha em cima de alguém', () => {
    const { mt, s, at } = setup();
    run(mt, SIM_DT, { z: FIRE });
    // the dreamer waits where the burst will end: follow its head and stand a cell past it
    for (let k = 0; k < Math.round((14 * BURST_STEP + 0.2) / SIM_DT) && !mt.wires.fences.length; k++) { const b = mt.wires.bursts[0]; if (b) Object.assign(s.body, { x: at.x, z: b.cz + 0.5 }); s.son!.invuln = 1; run(mt, SIM_DT, { z: DOWN }); }
    expect(mt.wires.fences.length).toBeLessThanOrEqual(1);
    expect(canStand(mt.map, s.body, s.body.x, s.body.z)).toBe(true);
  });
});
