import { describe, it, expect } from 'vitest';
import { sizeLayout, parseLayout, type LayoutDef } from './layout';
import { buildMap, W } from './map';

/**
 * A tiny school: a corridor (z 10–11) with room A (west) and room B (east) to the north, each with a door and four
 * drawers, and a stair going up from the corridor. Closing B (médio) or B plus the stair and the whole upper floor
 * (pequeno).
 */
function tiny(): LayoutDef {
  const g = [0, 1].map(() => Array.from({ length: W }, () => [...'#'.repeat(W)]));
  const fill = (l: number, x0: number, z0: number, x1: number, z1: number, c: string) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g[l][z][x] = c; };
  fill(0, 1, 10, 30, 11, '.');
  fill(0, 2, 2, 8, 8, '.'); g[0][9][5] = 'D'; for (let x = 3; x <= 6; x++) g[0][3][x] = 'c';
  fill(0, 12, 2, 18, 8, '.'); g[0][9][15] = 'D'; for (let x = 13; x <= 16; x++) g[0][3][x] = 'c';
  fill(0, 20, 12, 27, 13, '^'); fill(1, 20, 12, 27, 13, '^'); fill(1, 28, 12, 31, 13, '.');
  g[0][40][40] = '~';
  return {
    floors: g.map((rows) => rows.map((r) => r.join(''))) as [string[], string[]],
    zones: [
      { level: 0, name: 'A', kind: 'room', type: 'class', x0: 2, z0: 2, x1: 8, z1: 8 },
      { level: 0, name: 'B', kind: 'room', type: 'class', x0: 12, z0: 2, x1: 18, z1: 8 },
      { level: 0, name: 'Corredor', kind: 'corridor', type: 'corridor', x0: 1, z0: 10, x1: 30, z1: 11 },
    ],
    ramps: [{ x0: 20, z0: 12, x1: 27, z1: 13, rise: 1, closeZ: 14 }],
    marks: { emA: [0, 4, 4], emB: [0, 14, 4] },
    spawn: { x: 20.5, z: 10.5, yaw: 0 },
    monsterSpawn: { level: 0, x: 3.5, z: 10.5 },
    exit: { x: 10.5, z: 11.5, cx: 10, cz: 12 },
    closed: {
      medio: [{ level: 0, x0: 12, z0: 2, x1: 18, z1: 9 }, { level: 0, x0: 39, z0: 39, x1: 41, z1: 41 }],
      pequeno: [{ level: 0, x0: 12, z0: 2, x1: 18, z1: 9 }, { level: 1, x0: 0, z0: 0, x1: W - 1, z1: W - 1 }],
    },
  };
}
const at = (d: LayoutDef, l: number, x: number, z: number) => d.floors[l][z][x];

describe('tamanhos da escola', () => {
  it('grande é o mapa sem mexer', () => {
    const d = tiny();
    expect(sizeLayout(d, 'grande')).toBe(d);
  });
  it('fechar uma sala tapa a porta com entulho e some com o que tem dentro', () => {
    const d = sizeLayout(tiny(), 'medio');
    expect(at(d, 0, 15, 9)).toBe('R');
    expect(at(d, 0, 15, 5)).toBe('#');
    expect(at(d, 0, 14, 3)).toBe('#');
    expect(at(d, 0, 5, 9)).toBe('D');
    const m = parseLayout(d);
    expect(m.containers.length).toBe(4);
    expect(m.containers.every((c) => c.cx <= 8)).toBe(true);
    expect(d.zones.map((z) => z.name)).toEqual(['A', 'Corredor']);
    expect(Object.keys(d.marks)).toEqual(['emA']);
  });
  it('o vazio dentro de um fechamento continua vazio', () => {
    expect(at(sizeLayout(tiny(), 'medio'), 0, 40, 40)).toBe('~');
  });
  it('a escada que leva a um andar fechado some, tapada com entulho no pé', () => {
    const d = sizeLayout(tiny(), 'pequeno');
    expect(d.ramps).toEqual([]);
    expect(d.floors.some((rows) => rows.some((r) => r.includes('^')))).toBe(false);
    expect(at(d, 0, 22, 12)).toBe('R');
    expect(at(d, 0, 22, 13)).toBe('#');
    expect(d.floors[1].every((r) => /^[#~]+$/.test(r))).toBe(true);
    expect(() => parseLayout(d)).not.toThrow();
  });
  it('não muda o mapa original', () => {
    const d = tiny(), before = JSON.stringify(d);
    sizeLayout(d, 'pequeno');
    expect(JSON.stringify(d)).toBe(before);
  });
  it('nascença, saída ou Carniceiro dentro de um fechamento é erro', () => {
    const d = tiny(); d.spawn = { x: 14.5, z: 5.5, yaw: 0 };
    expect(() => sizeLayout(d, 'medio')).toThrow(/fechad/);
    const e = tiny(); e.monsterSpawn = { level: 1, x: 29.5, z: 12.5 };
    expect(() => sizeLayout(e, 'pequeno')).toThrow(/fechad/);
    expect(() => sizeLayout(e, 'medio')).not.toThrow();
  });
  it('buildMap com tamanho não põe saque em ala fechada', () => {
    const m = buildMap(3, tiny(), { keys: 1, locks: false, size: 'medio' });
    expect(m.containers.filter((c) => c.loot).every((c) => c.cx <= 8)).toBe(true);
    expect(m.containers.some((c) => c.loot === 'key')).toBe(true);
  });
});
