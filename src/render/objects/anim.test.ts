import { describe, it, expect } from 'vitest';
import { buildMap, W, idx, FLOOR, SOLID, B_NONE, B_PROP, type Container, type Pallet } from '../../sim/map';
import { palletFallAngle, PALLET_REST, PALLET_FALL, DoorSpring, drawerTarget, approach, breakingPallet, containerFront, type GameLike } from './anim';

const C: Container = { id: 3, level: 0, cx: 5, cz: 5, kind: 'gaveta', loot: null, searched: false, zone: 0 };
const emptyMap = () => {
  const n = W * W, cells = [new Uint8Array(n).fill(SOLID), new Uint8Array(n).fill(SOLID)], block = [new Uint8Array(n), new Uint8Array(n)];
  const zoneOf = [new Int16Array(n).fill(-1), new Int16Array(n).fill(-1)];
  return { cells, block, zoneOf, lockers: [], containers: [] as Container[], pallets: [] as Pallet[], zones: [], props: [] } as unknown as GameLike['map'];
};

describe('queda da barricada', () => {
  it('começa em pé e termina inclinada em ~1,05 rad', () => {
    expect(palletFallAngle(0)).toBe(0);
    expect(palletFallAngle(0.4)).toBeCloseTo(PALLET_REST, 3);
    expect(palletFallAngle(5)).toBeCloseTo(PALLET_REST, 3);
  });
  it('chega ao apoio em 0,25 s e nunca passa muito dele', () => {
    expect(PALLET_FALL).toBe(0.25);
    expect(palletFallAngle(0.25)).toBeGreaterThan(PALLET_REST - 0.02);
    for (let t = 0; t < 1; t += 0.005) expect(palletFallAngle(t)).toBeLessThanOrEqual(PALLET_REST + 0.05);
  });
  it('acelera (cai, não desliza)', () => { expect(palletFallAngle(0.125)).toBeLessThan(PALLET_REST * 0.4); });
  it('topo apoiado a ~1,1 m', () => { expect(2.3 * Math.cos(PALLET_REST)).toBeCloseTo(1.13, 1); });
});

describe('mola da porta', () => {
  it('abre rápido e volta a fechar', () => {
    const d = new DoorSpring(); d.kick(1.9); let max = 0;
    for (let i = 0; i < 6; i++) { d.step(1 / 60); max = Math.max(max, d.angle); }
    expect(max).toBeGreaterThan(1.7);
    for (let i = 0; i < 300; i++) d.step(1 / 60);
    expect(d.angle).toBeLessThan(0.02);
  });
  it('dt grande ou zero não explode', () => {
    const d = new DoorSpring(); d.kick(1.9); d.step(0);
    for (let i = 0; i < 50; i++) { d.step(0.1); expect(Number.isFinite(d.angle)).toBe(true); expect(d.angle).toBeGreaterThanOrEqual(0); expect(d.angle).toBeLessThanOrEqual(2); }
  });
});

describe('gaveta', () => {
  it('segue o progresso da busca deste recipiente', () => { expect(drawerTarget(C, { kind: 'search', progress: 0.5, target: C.id })).toBeCloseTo(0.575); });
  it('outra ação ou outro alvo: fechada; procurada: entreaberta', () => {
    expect(drawerTarget(C, { kind: 'search', progress: 0.5, target: 99 })).toBe(0);
    expect(drawerTarget(C, { kind: 'heal', progress: 0.5, target: C.id })).toBe(0);
    expect(drawerTarget({ ...C, searched: true }, null)).toBe(0.35);
  });
  it('approach volta em 0,3 s', () => { let v = 1; for (let i = 0; i < 18; i++) v = approach(v, 0, 1 / 60); expect(v).toBe(0); });
  it('approach com dt 0 não muda', () => { expect(approach(0.5, 1, 0)).toBe(0.5); });
});

describe('barricada sendo quebrada', () => {
  const g = (state: string, mx: number, ps: Pallet['state'] = 'down'): GameLike => {
    const map = emptyMap();
    map.pallets.push({ id: 0, level: 0, cells: [[2, 2], [3, 2]], alongX: true, state: ps }, { id: 1, level: 0, cells: [[10, 10], [11, 10]], alongX: true, state: ps });
    return { map, monster: { x: mx, y: 0, z: 10.5, state, fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
  };
  it('a derrubada mais próxima até 2,5 m', () => { expect(breakingPallet(g('breaking', 11))).toBe(1); });
  it('longe demais, fora do estado ou em pé: nenhuma', () => {
    expect(breakingPallet(g('breaking', 15))).toBe(-1);
    expect(breakingPallet(g('chase', 11))).toBe(-1);
    expect(breakingPallet(g('breaking', 11, 'up'))).toBe(-1);
  });
});

describe('frente do recipiente', () => {
  it('aponta para célula livre no mapa real', () => {
    const map = buildMap(1);
    for (const c of map.containers) {
      const [dx, dz] = containerFront(map, c), i = idx(c.cx + dx, c.cz + dz);
      expect(Math.abs(dx) + Math.abs(dz)).toBe(1);
      expect(map.cells[c.level][i]).toBe(FLOOR);
      expect(map.block[c.level][i]).toBe(B_NONE);
    }
  });
  it('preferência +z, −z, +x, −x e [0,1] sem saída', () => {
    const map = emptyMap(), open = (x: number, z: number) => { map.cells[0][idx(x, z)] = FLOOR; };
    open(5, 5); open(6, 5); open(4, 5);
    expect(containerFront(map, C)).toEqual([1, 0]);
    open(5, 4); expect(containerFront(map, C)).toEqual([0, -1]);
    map.block[0][idx(5, 4)] = B_PROP; expect(containerFront(map, C)).toEqual([1, 0]);
    const closed = emptyMap(); expect(containerFront(closed, C)).toEqual([0, 1]);
  });
});
