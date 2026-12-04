import { describe, it, expect } from 'vitest';
import { parseLayout, LayoutDef } from './layout';
import { W, H, rampHeight, Ramp } from './map';
import { ESCOLA } from './layoutData';

/** Pads a small sketch with walls up to the full W×W grid. */
const pad = (rows: string[]): string[] => {
  const out = rows.map((r) => r.padEnd(W, '#'));
  while (out.length < W) out.push('#'.repeat(W));
  return out;
};
const SKETCH = [
  '##########',
  '#L.....c.#',
  '#........#',
  '#...*....#',
  '#........#',
  '####DD####',
  '#...PP...#',
  '#..W.....#',
  '##########',
];
const def = (floor0: string[] = SKETCH): LayoutDef => ({
  floors: [pad(floor0), pad([])],
  zones: [
    { level: 0, name: 'Sala Teste', kind: 'room', type: 'class', x0: 1, z0: 1, x1: 8, z1: 4 },
    { level: 0, name: 'Corredor Teste', kind: 'corridor', type: 'corridor', x0: 1, z0: 6, x1: 8, z1: 7 },
  ],
  ramps: [],
  marks: { centro: [0, 4, 3] },
  spawn: { x: 2.5, z: 7.5, yaw: 0 },
  monsterSpawn: { level: 0, x: 7.5, z: 7.5 },
  exit: { x: 4.5, z: 7.5, cx: 4, cz: 8 },
  infirmaryMedkit: [0, 7, 1],
});

describe('parseLayout', () => {
  const map = parseLayout(def());
  it('portas de 2 células ficam ligadas à sala', () => {
    const room = map.zones.find((z) => z.name === 'Sala Teste')!;
    expect(room.doors.length).toBe(2);
    expect(room.doors.every((d) => d.oz === 6)).toBe(true);
  });
  it('armário aponta para o chão livre (oposto à parede)', () => {
    expect(map.lockers.length).toBe(1);
    expect([map.lockers[0].dx, map.lockers[0].dz]).toEqual([1, 0]);
  });
  it('barricada de 2 células ao longo de X', () => {
    expect(map.pallets.length).toBe(1);
    expect(map.pallets[0].cells.length).toBe(2);
    expect(map.pallets[0].alongX).toBe(true);
  });
  it('janela, gaveta, lâmpada e marcos', () => {
    expect(map.windows.length).toBe(1);
    expect(map.containers[0].kind).toBe('gaveta');
    expect(map.lamps.length).toBe(1);
    expect(map.marks.centro).toEqual({ x: 4.5, y: 0, z: 3.5 });
  });
  it('linha com tamanho errado dá erro com andar e linha', () => {
    const d = def(); d.floors[0][3] = d.floors[0][3].slice(0, W - 1);
    expect(() => parseLayout(d)).toThrow(/andar 0, linha 3/);
  });
  it('caractere desconhecido dá erro', () => {
    const s = [...SKETCH]; s[2] = '#...X....#';
    expect(() => parseLayout(def(s))).toThrow(/caractere 'X'/);
  });
  it('barricada de 3 células dá erro', () => {
    const s = [...SKETCH]; s[6] = '#...PPP..#';
    expect(() => parseLayout(def(s))).toThrow(/barricada/);
  });
  it('barricada em L dá erro', () => {
    const s = [...SKETCH]; s[6] = '#...PP...#'; s[7] = '#..W.P...#';
    expect(() => parseLayout(def(s))).toThrow(/barricada/);
  });
  it('barricada em T dá erro', () => {
    const s = [...SKETCH]; s[6] = '#....P...#'; s[7] = '#..WPP...#';
    expect(() => parseLayout(def(s))).toThrow(/barricada/);
  });
  it('armário sem chão na frente dá erro', () => {
    const s = [...SKETCH]; s[8] = '##########L';
    expect(() => parseLayout(def(s))).toThrow(/armário/);
  });
});

describe('rampHeight', () => {
  const down: Ramp = { x0: 1, z0: 1, x1: 7, z1: 2, rise: -1, closeZ: 3 };
  const up: Ramp = { x0: 38, z0: 43, x1: 44, z1: 44, rise: 1, closeZ: 43 };
  it('rampa que desce em X', () => { expect(rampHeight(down, 1)).toBeCloseTo(H); expect(rampHeight(down, 8)).toBeCloseTo(0); });
  it('rampa que sobe em X', () => { expect(rampHeight(up, 38)).toBeCloseTo(0); expect(rampHeight(up, 45)).toBeCloseTo(H); });
});

describe('ordem de carregamento', () => {
  it('carregar layout.ts antes da planta não perde a cor da luz do pátio', () => {
    const posts = parseLayout(ESCOLA).lamps.filter((l) => l.level === 0 && l.y > 4);
    expect(posts.length).toBeGreaterThan(0);
    for (const l of posts) expect(l.color).toEqual([0.72, 0.85, 1]);
  });
});
