import { describe, it, expect } from 'vitest';
import { ESCOLA } from './layoutData';
import { buildMap, idx, W, H, STEP, B_NONE, B_PALLET, B_WINDOW, type GameMap } from './map';
import { Nav } from './nav';
import { Game } from './game';
import { Match } from './match';
import type { SchoolSize } from './layout';

/** ids of the rooms with search containers on a floor of the school */
const parseLayoutRooms = (level: number) => [...new Set(buildMap(1, ESCOLA).containers.filter((c) => c.level === level && c.zone >= 0).map((c) => c.zone))];
const SIZES: SchoolSize[] = ['pequeno', 'medio', 'grande'];
const N = W * W;
const build = (size: SchoolSize, seed = 5) => buildMap(seed, ESCOLA, { keys: 5, locks: true, secondExit: true, size });

/** Every node (floor 0, floor 1, stair) a person reaches on foot from the start; doors, windows and barricades pass. */
function reach(map: GameMap): Uint8Array {
  const nav = new Nav(map), seen = new Uint8Array(3 * N);
  const passable = (j: number) => {
    const l = (j / N) | 0; if (l === 2) return true;
    const b = map.block[l][j - l * N]; return b === B_NONE || b === B_PALLET || b === B_WINDOW;
  };
  const start = idx(Math.floor(map.spawn.x), Math.floor(map.spawn.z));
  const stack = [start]; seen[start] = 1;
  while (stack.length) {
    const i = stack.pop()!, c = i % N, cx = c % W, cz = (c / W) | 0, h = nav.nodeH[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
      for (let l = 0; l < 3; l++) {
        const j = l * N + idx(nx, nz), h2 = nav.nodeH[j];
        if (h2 !== h2 || seen[j] || Math.abs(h2 - h) > STEP || !passable(j)) continue;
        seen[j] = 1; stack.push(j);
      }
    }
  }
  return seen;
}
/** reached at floor `level` over cell (x, z) (floor node, or a stair node at about that height) */
const at = (map: GameMap, r: Uint8Array, level: number, x: number, z: number) => {
  const c = idx(Math.floor(x), Math.floor(z));
  return r[level * N + c] === 1 || (r[2 * N + c] === 1 && map.ramp[c] !== 0);
};
const near = (map: GameMap, r: Uint8Array, level: number, x: number, z: number) =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => at(map, r, level, x + dx, z + dz));
const count = (r: Uint8Array) => r.reduce((s, v) => s + v, 0);
const shut = (size: SchoolSize) => {
  const out = [new Uint8Array(N), new Uint8Array(N)];
  if (size !== 'grande') for (const a of ESCOLA.closed?.[size] ?? []) for (let z = a.z0; z <= a.z1; z++) for (let x = a.x0; x <= a.x1; x++) out[a.level][idx(x, z)] = 1;
  return out;
};

describe('a escola nova', () => {
  const maps = Object.fromEntries(SIZES.map((s) => { const m = build(s); return [s, { m, r: reach(m) }]; })) as Record<SchoolSize, { m: GameMap; r: Uint8Array }>;

  it.each(SIZES)('%s: início, saídas, Carniceiro e kit médico se alcançam a pé', (s) => {
    const { m, r } = maps[s];
    expect(at(m, r, 0, m.exit.x, m.exit.z)).toBe(true);
    expect(at(m, r, 0, m.exit2!.x, m.exit2!.z)).toBe(true);
    expect(at(m, r, ESCOLA.monsterSpawn.level, ESCOLA.monsterSpawn.x, ESCOLA.monsterSpawn.z)).toBe(true);
    const [ml, mx, mz] = ESCOLA.infirmaryMedkit!;
    expect(near(m, r, ml, mx, mz)).toBe(true);
  });
  it.each(SIZES)('%s: toda sala aberta se alcança', (s) => {
    const { m, r } = maps[s];
    const rooms = m.zones.filter((z) => z.kind === 'room');
    expect(rooms.length).toBeGreaterThan(5);
    for (const z of rooms) expect(z.free.some((i) => at(m, r, z.level, i % W, (i / W) | 0)), z.name).toBe(true);
  });
  it.each(SIZES)('%s: nada de ala fechada se alcança', (s) => {
    const { m, r } = maps[s], sh = shut(s);
    for (let l = 0; l < 2; l++) for (let c = 0; c < N; c++) if (sh[l][c]) expect(r[l * N + c], `andar ${l}, ${c % W},${(c / W) | 0}`).toBe(0);
  });
  it('o médio é menor que o grande (as alas das notas dão ~80% da área a pé), o pequeno menor que o médio', () => {
    const g = count(maps.grande.r), md = count(maps.medio.r), p = count(maps.pequeno.r);
    expect(md / g).toBeGreaterThan(0.6); expect(md / g).toBeLessThan(0.85);
    expect(p).toBeLessThan(md);
  });
  it('escadas: noroeste no grande e no médio; sudeste e torre só no grande; no pequeno nada sobe', () => {
    const up = (s: SchoolSize, mark: string) => { const [l, x, z] = ESCOLA.marks[mark]; return at(maps[s].m, maps[s].r, l, x, z); };
    expect(up('grande', 'escadaNO_topo')).toBe(true); expect(up('grande', 'escadaSE_topo')).toBe(true);
    expect(up('grande', 'torre_topo')).toBe(true); expect(up('grande', 'corr_leste2')).toBe(true);
    expect(up('medio', 'escadaNO_topo')).toBe(true); expect(up('medio', 'corr_sul2')).toBe(true);
    expect(up('medio', 'escadaSE_topo')).toBe(false); expect(up('medio', 'corr_leste2')).toBe(false);
    expect(maps.pequeno.r.subarray(N, 2 * N).some((v) => v === 1)).toBe(false);
    expect(maps.grande.m.ramps.length).toBe(3); expect(maps.medio.m.ramps.length).toBe(1); expect(maps.pequeno.m.ramps.length).toBe(0);
  });
  it.each(SIZES)('%s: as 5 chaves caem em gavetas alcançáveis', (s) => {
    for (const seed of [1, 2, 3, 4]) {
      const m = build(s, seed), r = reach(m), keys = m.containers.filter((c) => c.loot === 'key');
      expect(keys.length).toBe(5);
      for (const c of keys) expect(near(m, r, c.level, c.cx, c.cz), `${c.level},${c.cx},${c.cz}`).toBe(true);
    }
  });
  it('a torre sobe em espiral até a passarela, no grande', () => {
    const { m } = maps.grande, nav = new Nav(m);
    const [, tx, tz] = ESCOLA.marks.torre_porta, [, bx, bz] = ESCOLA.marks.torre_topo;
    const path = nav.findPath({ x: tx + 0.5, y: 0, z: tz + 0.5 }, { x: bx + 0.5, y: H, z: bz + 0.5 });
    expect(path).not.toBeNull();
  });
  it('uma cópia da escola sem a gaveta do kit ou com gavetas num só quarto de cima ainda sobe (saque tolerante)', () => {
    const edit = (cells: [number, number, number][]) => {
      const floors = ESCOLA.floors.map((rows) => rows.map((r) => [...r])) as string[][][];
      for (const [l, x, z] of cells) floors[l][z][x] = '.';
      return { ...ESCOLA, floors: floors.map((rows) => rows.map((r) => r.join(''))) as [string[], string[]] };
    };
    const [ml, mx, mz] = ESCOLA.infirmaryMedkit!;
    expect(() => buildMap(2, edit([[ml, mx, mz]]))).not.toThrow();
    // drawers left upstairs in one room only
    const g = parseLayoutRooms(1), keep = g[0], drop: [number, number, number][] = [];
    for (const c of buildMap(1, ESCOLA).containers) if (c.level === 1 && c.zone !== keep) drop.push([1, c.cx, c.cz]);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = buildMap(seed, edit(drop));
      expect(m.containers.filter((c) => c.loot === 'key').length).toBe(3);
    }
  });
  it('toda sala tem uma porta de ao menos 2 m', () => {
    const { m } = maps.grande;
    for (const z of m.zones.filter((q) => q.kind === 'room')) {
      const wide = z.doors.some((d) => z.doors.some((e) => Math.abs(d.cx - e.cx) + Math.abs(d.cz - e.cz) === 1));
      expect(wide, z.name).toBe(true);
    }
  });
  it('o jogo de 1 jogador e a partida sobem nos três tamanhos', () => {
    expect(() => new Game(3)).not.toThrow();
    for (const size of SIZES) expect(() => new Match(3, [{ id: 'a', side: 'sonhador' }, { id: 'b', side: 'pesadelo' }], { size, enemies: true })).not.toThrow();
    for (const size of SIZES) expect(new Match(3, [{ id: 'a', side: 'sonhador' }], { size, keys: 12 }).map.containers.filter((c) => c.loot === 'key').length).toBe(12);
  });
});
