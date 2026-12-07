import { describe, it, expect } from 'vitest';
import { canStand, SP_RUN } from './body';
import { noInput, type Input } from './game';
import { Match, SIM_DT, modsOf, applyWorld } from './match';
import { buildMap, idx, B_NONE, B_WIRE, FLOOR } from './map';
import { lane } from './testLane';
import { PES_SPEED, SON_HP, HOLD_LUNGE } from './mrules';
import { ZEL_SPEED, ZEL_DRAG, WIRE_LIFE, WIRE_MAX, WIRE_SLOW, WIRE_SLOW_TIME, WIRE_GAP, BURST_STEP, BURST_RANGE, BURST_W, BURST_CHARGES, BURST_GAP, BURST_RECHARGE, FENCE_W, FENCE_LIFE, FENCE_SINK, FENCE_OPEN, RED_TIME, applyFences, Wires, wireBetween, wireList, fenceList } from './zelador';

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
    run(mt, SIM_DT, { z: FIRE }); run(mt, BURST_RANGE * BURST_STEP + 0.1, { z: DOWN });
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
  /** a burst down the lane with these bodies standing in the school; returns the wire and the map once the fence is up */
  const fenced = (bodies: (cells: [number, number][]) => { x: number; y: number; z: number }[]) => {
    const dry = (bs: { x: number; y: number; z: number }[]) => { const map = buildMap(7), at = lane(map), w = new Wires(map); w.start('z', 0, at.x, at.z, 0, -1); for (let k = 0; k < 400 && !w.fences.length && w.bursts.length; k++) w.update(SIM_DT, () => {}, bs); return { map, w }; };
    const first = dry([]), cells = first.w.fences[0].cells.map((c) => [...c] as [number, number]);
    return { cells, ...dry(bodies(cells)) };
  };
  it('a parede nunca fecha em cima de alguém: o quadrado de quem está ali fica aberto', () => {
    const r = fenced((cells) => [{ x: cells[1][0] + 0.5, y: 0, z: cells[1][1] + 0.5 }]);
    expect(r.cells.length).toBeGreaterThanOrEqual(3);
    const [cx, cz] = r.cells[1];
    expect(r.w.fences[0].cells.some(([x, z]) => x === cx && z === cz)).toBe(false);
    expect(r.map.block[0][idx(cx, cz)]).toBe(B_NONE);
    expect(r.w.fences[0].cells.length).toBe(r.cells.length - 1);
  });
  it('quem aparece dentro de uma parede já de pé (renasceu, saiu de um armário) abre o quadrado em que está', () => {
    const r = fenced(() => []), [cx, cz] = r.cells[0];
    expect(r.map.block[0][idx(cx, cz)]).toBe(B_WIRE);
    r.w.update(SIM_DT, () => {}, [{ x: cx + 0.5, y: 0, z: cz + 0.5 }]);
    expect(r.map.block[0][idx(cx, cz)]).toBe(B_NONE); expect(r.w.fences[0].cells.length).toBe(r.cells.length - 1);
    // someone merely pressed against it opens nothing
    const [ox, oz] = r.cells[1];
    r.w.update(SIM_DT, () => {}, [{ x: ox + 0.5, y: 0, z: oz + 1.31 }]);
    expect(r.map.block[0][idx(ox, oz)]).toBe(B_WIRE);
  });
  it('uma parede que perdeu um quadrado para outra coisa (barricada quebrada) volta a fechá-lo', () => {
    const r = fenced(() => []), [cx, cz] = r.cells[0];
    r.map.block[0][idx(cx, cz)] = B_NONE; r.w.update(SIM_DT, () => {}, []);
    expect(r.map.block[0][idx(cx, cz)]).toBe(B_WIRE);
  });
  it('a parede some quando o Zelador que a fez chega perto: não o bloqueia', () => {
    const r = fenced(() => []), [cx, cz] = r.cells[0], f = r.w.fences[0];
    // far from it, or someone else near it: it stands
    r.w.update(SIM_DT, () => {}, [], [{ id: 'z', x: cx + 0.5, y: 0, z: cz + 0.5 + FENCE_OPEN + 0.5 }, { id: 'outro', x: cx + 0.5, y: 0, z: cz + 1.4 }, { id: 'z', x: cx + 0.5, y: 3, z: cz + 1.4 }]);
    expect(r.map.block[0][idx(cx, cz)]).toBe(B_WIRE); expect(f.t).toBeLessThan(1);
    // near: every cell opens at once and the fence sinks
    r.w.update(SIM_DT, () => {}, [], [{ id: 'z', x: cx + 0.5, y: 0, z: cz + 0.5 + FENCE_OPEN - 0.1 }]);
    for (const [x, z] of r.cells) expect(r.map.block[0][idx(x, z)]).toBe(B_NONE);
    expect(r.w.fences.length).toBe(1); expect(f.t).toBeGreaterThanOrEqual(FENCE_LIFE - FENCE_SINK);
    r.w.update(FENCE_SINK / 2, () => {}, [], []);
    for (const [x, z] of r.cells) expect(r.map.block[0][idx(x, z)]).toBe(B_NONE);   // sinking, it does not close again
    r.w.update(FENCE_SINK, () => {}, [], []); expect(r.w.fences.length).toBe(0);
  });
  it('uma parede afundando (o fim dos 8 s) já não bloqueia, nem no mapa de um convidado', () => {
    const r = fenced(() => []), [cx, cz] = r.cells[0];
    r.w.update(FENCE_LIFE - FENCE_SINK - 0.2, () => {}, []); expect(r.map.block[0][idx(cx, cz)]).toBe(B_WIRE);
    const guest = buildMap(7); applyFences(guest, r.w.pack()); expect(guest.block[0][idx(cx, cz)]).toBe(B_WIRE);
    r.w.update(0.25, () => {}, []); expect(r.map.block[0][idx(cx, cz)]).toBe(B_NONE); expect(r.w.fences.length).toBe(1);
    applyFences(guest, r.w.pack()); expect(guest.block[0][idx(cx, cz)]).toBe(B_NONE);
  });
  it('um tiro na parede a derruba inteira; um tiro para outro lado, não', () => {
    const { mt, s, z } = setup();
    run(mt, SIM_DT, { z: FIRE }); run(mt, BURST_RANGE * BURST_STEP + 0.1, { z: DOWN });
    const f = mt.wires.fences[0], [cx, cz] = f.cells[f.cells.length - 1], n = f.cells.length;
    Object.assign(z.body, { x: cx + 0.5, z: cz + 12 });   // the Zelador out of the way: it is the shot that fells it
    Object.assign(s.body, { x: cx + 0.5, z: cz + 0.5 + 4, yaw: Math.PI }); const evs = (mt as unknown as { events: { type: string }[] }).events; evs.length = 0;
    run(mt, SIM_DT, { s: { firePressed: true, fire: true } });   // facing away
    expect(mt.wires.fences[0].t).toBeLessThan(FENCE_LIFE - FENCE_SINK); expect(evs.some((e) => e.type === 'fenceDown')).toBe(false);
    s.body.yaw = 0; run(mt, 1.2, {}); run(mt, SIM_DT, { s: { firePressed: true, fire: true } });
    expect(evs.some((e) => e.type === 'fenceDown')).toBe(true);
    const body = { x: 0, y: 0, z: 0, yaw: 0, vault: null, moving: false, running: false, sneaking: false };
    expect(f.cells.length).toBe(n); for (const [x, zz] of f.cells) expect(canStand(mt.map, body, x + 0.5, zz + 0.5)).toBe(true);
    run(mt, FENCE_SINK + 0.1, {}); expect(mt.wires.fences.length).toBe(0);
  });
  it('o golpe não atravessa a parede de arame', () => {
    const r = fenced(() => []), [cx, cz] = r.cells[0];
    expect(wireBetween(r.map, 0, cx + 0.5, cz - 0.4, cx + 0.5, cz + 1.4)).toBe(true);
    expect(wireBetween(r.map, 0, cx + 0.5, cz + 1.4, cx + 0.5, cz + 2.9)).toBe(false);
    expect(wireBetween(r.map, 1, cx + 0.5, cz - 0.4, cx + 0.5, cz + 1.4)).toBe(false);
  });
  it('o arame vermelho vira rastro comum depois de 8 s e passa a contar no limite', () => {
    const map = buildMap(7), at = lane(map), w = new Wires(map), cx = Math.floor(at.x), cz = Math.floor(at.z);
    w.lay(0, cx, cz, true);
    w.update(RED_TIME - 0.1, () => {}, []); expect(w.at(0, cx, cz)!.red).toBe(true);
    w.update(0.2, () => {}, []); expect(w.at(0, cx, cz)!.red).toBe(false);
    w.update(WIRE_LIFE - RED_TIME, () => {}, []); expect(w.at(0, cx, cz)).toBeUndefined();
  });
  it('no limite, sai o arame mais velho, não o que foi posto primeiro e refeito depois', () => {
    const map = buildMap(7), w = new Wires(map), open: [number, number][] = [];
    for (let cz = 1; cz < 63 && open.length < WIRE_MAX + 1; cz++) for (let cx = 1; cx < 63 && open.length < WIRE_MAX + 1; cx++) if (w.lay(0, cx, cz)) open.push([cx, cz]);
    expect(open.length).toBe(WIRE_MAX + 1);
    const fresh = new Wires(buildMap(7));
    for (const [cx, cz] of open.slice(0, WIRE_MAX)) { fresh.lay(0, cx, cz); fresh.update(0.1, () => {}, []); }
    fresh.lay(0, open[0][0], open[0][1]);            // the first cell, strung again: now the newest
    fresh.lay(0, open[WIRE_MAX][0], open[WIRE_MAX][1]); // one over the limit
    expect(fresh.at(0, open[0][0], open[0][1])).toBeDefined(); expect(fresh.at(0, open[1][0], open[1][1])).toBeUndefined();
  });
  it('a rajada vai a 20 m, a 0,12 s por metro, e tem 2,5 m de largura', () => { expect(BURST_RANGE).toBe(20); expect(BURST_STEP).toBeCloseTo(0.12); expect(BURST_W).toBe(2.5); });
  it('o arame brota em toda a largura: o quadrado da linha e um de cada lado, sem atravessar parede', () => {
    const map = buildMap(7), at = lane(map), w = new Wires(map), cx = Math.floor(at.x), cz = Math.floor(at.z) - 1, up: string[] = [];
    const open = (x: number) => map.cells[0][idx(x, cz)] === FLOOR && map.block[0][idx(x, cz)] === B_NONE && !map.ramp[idx(x, cz)];
    w.start('z', 0, at.x, at.z, 0, -1); w.update(BURST_STEP + 0.001, (_l, x, z) => up.push(`${x},${z}`), []);
    const want = [cx]; if (open(cx - 1)) want.push(cx - 1); if (open(cx + 1)) want.push(cx + 1);
    expect(up.sort()).toEqual(want.map((x) => `${x},${cz}`).sort());
    for (const x of want) expect(w.at(0, x, cz)?.red).toBe(true);
    expect(w.at(0, cx - 2, cz)).toBeUndefined(); expect(w.at(0, cx + 2, cz)).toBeUndefined();
    // each cell comes up once, however long the burst runs
    w.update(BURST_STEP * 3, (_l, x, z) => up.push(`${x},${z}`), []);
    expect(new Set(up).size).toBe(up.length);
  });
  it('quem está ao lado da linha, dentro da largura, também é cortado', () => {
    const { mt, s, at, cz } = setup(), side = [-1, 1].find((d) => canStand(mt.map, s.body, at.x + d, cz - 2 + 0.5));
    if (side === undefined) return;   // this lane is one cell wide: nothing beside it to stand on
    Object.assign(s.body, { x: at.x + side, z: cz - 2 + 0.5 });
    run(mt, SIM_DT, { z: FIRE }); run(mt, BURST_STEP * 2 + 0.05, { z: DOWN });
    expect(s.son!.hp).toBe(SON_HP - 1);
  });
  it('soltar o botão direito ainda segurando o clique da rajada não emenda num golpe', () => {
    const { mt, z } = setup();
    run(mt, SIM_DT, { z: { heal: true, fire: true, firePressed: true } });
    expect(mt.wires.bursts.length).toBe(1);
    run(mt, 0.5, { z: { fire: true } });
    expect(z.pes!.attack).toBe('pronto');
    run(mt, 0.1); run(mt, SIM_DT * 2, { z: { fire: true, firePressed: true } });
    expect(z.pes!.attack).toBe('segurando');
  });
});
