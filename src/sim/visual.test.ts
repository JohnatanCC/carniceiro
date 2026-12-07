import { describe, it, expect } from 'vitest';
import { variantAt } from './visual';
import { buildMap } from './map';
import { parseLayout } from './layout';
import { ESCOLA } from './layoutData';
import { blankMap, toLayout, migrate, type EditMap } from '../editor/model';

describe('variantAt', () => {
  it('is deterministic and picks about 80 / 12 / 8 %', () => {
    expect(variantAt(5, 0, 3, 4)).toBe(variantAt(5, 0, 3, 4));
    const n = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 20000; i++) n[variantAt(9, i & 1, i % 141, Math.floor(i / 141))]++;
    expect(n.a / 20000).toBeGreaterThan(0.76); expect(n.a / 20000).toBeLessThan(0.84);
    expect(n.b / 20000).toBeGreaterThan(0.09); expect(n.b / 20000).toBeLessThan(0.15);
    expect(n.c / 20000).toBeGreaterThan(0.05); expect(n.c / 20000).toBeLessThan(0.11);
  });
});

describe('visual data of a map', () => {
  it('the built-in school has seed 1, a little wear and the decals placed on it in the editor', () => {
    const v = buildMap(1).visual;
    expect(v.seed).toBe(1); expect(v.wear).toBe('pouco');
    expect(v.decals.length).toBeGreaterThan(0); expect(v.decals).toEqual(ESCOLA.decals);
  });
  it('travels from the editor to the game', () => {
    const m: EditMap = { ...blankMap('t', 32, 1), visualSeed: 77, wear: 'muito', decals: [{ level: 0, x: 3, z: 4, face: 'chao', id: 'mancha_1', rot: 1, flip: true, scale: 1 }] };
    const v = parseLayout(toLayout(m), []).visual;
    expect(v.seed).toBe(77); expect(v.wear).toBe('muito'); expect(v.decals).toEqual(m.decals);
  });
  it('a new map gets its own seed', () => {
    expect(blankMap('a', 32, 1).visualSeed).toBeGreaterThan(0);
  });
});

describe('migrate', () => {
  it('turns a v1 map into v2 with a seed taken from its id', () => {
    const { visualSeed: _s, wear: _w, decals: _d, ...v1 } = { ...blankMap('old', 32, 1), v: 1 };
    const a = migrate(v1, 'mabc'), b = migrate(v1, 'mabc');
    expect(a.v).toBe(2); expect(a.wear).toBe('pouco'); expect(a.decals).toEqual([]);
    expect(a.visualSeed).toBe(b.visualSeed); expect(a.visualSeed).toBeGreaterThan(0);
    expect(migrate(v1, 'mxyz').visualSeed).not.toBe(a.visualSeed);
  });
  it('leaves a v2 map alone', () => {
    const m = blankMap('new', 32, 1);
    expect(migrate(m, 'id')).toEqual(m);
  });
});
