import { describe, it, expect } from 'vitest';
import { parseLayout, LayoutDef } from './layout';
import { W, idx, buildMap, FLOOR } from './map';
import { Game, noInput } from './game';

/** A tiny custom map: one room (no yard, no infirmary), an east-facing exit, exact-cell zones. */
const pad = (rows: string[]): string[] => { const out = rows.map((r) => r.padEnd(W, '#')); while (out.length < W) out.push('#'.repeat(W)); return out; };
const ROWS = [
  '############',
  '#C...c....L#',
  '#..........#',
  '#....*.....#',
  '#c.........#',
  '#####DD#####',
  '#...........',
  '############',
];
const roomCells: number[] = [], corrCells: number[] = [];
for (let z = 1; z <= 4; z++) for (let x = 1; x <= 10; x++) roomCells.push(idx(x, z));
for (let x = 1; x <= 10; x++) corrCells.push(idx(x, 6));
const custom = (): LayoutDef => ({
  floors: [pad(ROWS), pad([])],
  zones: [
    { level: 0, name: 'Sala', kind: 'room', type: 'class', x0: 1, z0: 1, x1: 10, z1: 4, cells: roomCells },
    { level: 0, name: 'Corredor', kind: 'corridor', type: 'corridor', x0: 1, z0: 6, x1: 11, z1: 6, cells: corrCells },
  ],
  ramps: [], marks: {},
  spawn: { x: 2.5, z: 6.5, yaw: 0 }, monsterSpawn: { level: 0, x: 5.5, z: 2.5 },
  exit: { x: 10.5, z: 6.5, cx: 11, cz: 6 },
  paint: [pad(['', '#b', '', '', '', '', '', '#e']).map((r) => r.replace(/#/g, ' ')), pad([]).map((r) => r.replace(/#/g, ' '))],
});

describe('layout com células exatas e acabamentos', () => {
  const map = parseLayout(custom());
  it('zona com cells usa só essas células', () => {
    expect(map.zoneOf[0][idx(3, 2)]).toBe(0);
    expect(map.zoneOf[0][idx(3, 6)]).toBe(1);
    expect(map.zoneOf[0][idx(0, 0)]).toBe(-1);
  });
  it('portas da sala achadas pela vizinhança', () => {
    const room = map.zones[0];
    expect(room.doors.map((d) => `${d.cx},${d.cz}>${d.ox},${d.oz}`).sort()).toEqual(['5,5>5,6', '6,5>6,6']);
    expect(map.zoneOf[0][idx(5, 5)]).toBe(0);
  });
  it('acabamento por célula', () => {
    expect(String.fromCharCode(map.paint[0][idx(1, 1)])).toBe('b');
    expect(String.fromCharCode(map.paint[0][idx(1, 7)])).toBe('e');
    expect(map.paint[0][idx(2, 2)]).toBe(0);
  });
  it('com a lista de problemas, não lança: anota e pula', () => {
    const d = custom(); d.floors[0][2] = '#....PPP...#'.padEnd(W, '#'); d.floors[0][0] = '#####L######'.padEnd(W, '#');
    const problems: string[] = [];
    const m = parseLayout(d, problems);
    expect(problems.some((p) => /barricada/.test(p))).toBe(true);
    expect(problems.some((p) => /armário/.test(p))).toBe(true);
    expect(m.pallets.length).toBe(0);
    expect(m.lockers.length).toBe(1);
  });
});

describe('mapa próprio no jogo', () => {
  it('sorteia 3 chaves em contêineres diferentes, sem enfermaria', () => {
    for (const seed of [1, 2, 3]) {
      const m = buildMap(seed, custom());
      expect(m.containers.filter((c) => c.loot === 'key').length).toBe(3);
    }
  });
  it('mapa sem 3 gavetas/armários dá erro claro', () => {
    const d = custom(); d.floors[0][1] = '#....c....L#'.padEnd(W, '#');
    expect(() => buildMap(1, d)).toThrow(/3 gavetas/);
  });
  it('o jogo roda 20 s sem pátio e com tudo ligado', () => {
    const g = new Game(5, { layout: custom() });
    expect(g.map.cells[0][idx(Math.floor(g.player.x), Math.floor(g.player.z))]).toBe(FLOOR);
    for (let t = 0; t < 20; t += 0.05) g.update(0.05, { ...noInput(), mz: 1, yaw: g.player.yaw + 0.01 * t });
    expect(['playing', 'dead']).toContain(g.status);
  });
  it('saída virada para leste: o foco aparece na frente dela', () => {
    const g = new Game(5, { layout: custom(), skillChecks: false, hands: false, twisted: false });
    g.monster.update = () => {};
    g.player.x = 9.8; g.player.z = 6.5; g.player.yaw = -Math.PI / 2;
    g.update(0.05, { ...noInput(), yaw: -Math.PI / 2 });
    expect(g.focus?.type).toBe('exit');
  });
});
