import {
  GameMap, Lamp, Ramp, Zone, ZoneKind, W, H, CEIL, FLOOR, VOID, SOLID, idx,
  B_NONE, B_LOCKER, B_CONTAINER, B_PROP, B_RUBBLE, B_WINDOW, B_TALL,
} from './map';

export interface ZoneDef {
  level: number; name: string; kind: ZoneKind; type: string; x0: number; z0: number; x1: number; z1: number;
  /** exact cells (idx) of the zone; without it the whole rectangle is used */
  cells?: number[];
}
/** The school's sizes: grande is the whole map, the others close wings of it (`LayoutDef.closed`). */
export type SchoolSize = 'pequeno' | 'medio' | 'grande';
export const SIZE_NAME: Record<SchoolSize, string> = { pequeno: 'pequeno', medio: 'médio', grande: 'grande' };
/** A closed rectangle of cells on one floor (both ends included). */
export interface Area { level: number; x0: number; z0: number; x1: number; z1: number }
export interface LayoutDef {
  /** one string per row (z), one char per cell (x); W×W per floor */
  floors: [string[], string[]];
  zones: ZoneDef[];
  ramps: Ramp[];
  marks: Record<string, [level: number, x: number, z: number]>;
  /** "level,x,z" → lamp power, for lamps that differ from the default */
  lampPower?: Record<string, number>;
  extraLamps?: Lamp[];
  spawn: { x: number; z: number; yaw: number };
  monsterSpawn: { level: number; x: number; z: number };
  exit: { x: number; z: number; cx: number; cz: number };
  /** a second exit, used only by multiplayer matches */
  exit2?: { x: number; z: number; cx: number; cz: number };
  /** container that always holds a medkit (the school's infirmary) */
  infirmaryMedkit?: [level: number, cx: number, cz: number];
  /** per-cell finish, one char per cell like `floors` (' ' or '.' = default): wall finish on solid cells, floor finish on open ones */
  paint?: [string[], string[]];
  /** the look (visual.ts): seed of variations and automatic wear, how much wear, decals placed by hand */
  visualSeed?: number; wear?: Wear; decals?: DecalDef[];
  /** wings closed in the smaller sizes (see sizeLayout); grande has none */
  closed?: Partial<Record<'medio' | 'pequeno', Area[]>>;
}

import { WARM, COLD } from './colors';
import { DEFAULT_VISUAL, type Wear, type DecalDef } from './visual';
export { WARM, COLD };
const LAMP_POWER = 0.7;
const PROPS: Record<string, string> = { k: 'desk', t: 'table', s: 'shelf', b: 'bench', B: 'bed', p: 'piano', o: 'pillar', f: 'planter', y: 'post', x: 'bin', h: 'fountain', a: 'cabinet', q: 'plant', z: 'sofa', n: 'counter', v: 'showcase', e: 'skeleton', i: 'stand' };
/** yard lamp post: light on top of the pole */
const POST_Y = 4.2, POST_POWER = 1.1;
const FLOORISH = new Set(['.', 'D', 'g', '*', '+']);
const KNOWN = new Set(['#', '~', 'R', 'L', 'c', 'C', 'P', 'W', '^', ...FLOORISH, ...Object.keys(PROPS)]);
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const PASSABLE = new Set([...FLOORISH, '^', 'R', 'L', 'c', 'C', 'P', 'W', ...Object.keys(PROPS)]);
/**
 * The layout of one size: inside each closed area every cell but the void becomes wall, and each closed cell that was
 * passable and touches an open cell outside becomes rubble, so a closed wing shows as rubble in its doors. Stairs that
 * touch a closed area go too (closed on both floors), and so do zones and marks inside. Grande is `def` itself.
 * Throws when the start, an exit, the Carniceiro's start or the fixed medkit is closed.
 */
export function sizeLayout(def: LayoutDef, size: SchoolSize): LayoutDef {
  const areas = size === 'grande' ? [] : def.closed?.[size] ?? [];
  if (!areas.length) return def;
  const N = W * W, shut = [new Uint8Array(N), new Uint8Array(N)];
  for (const a of areas) for (let z = Math.max(0, a.z0); z <= Math.min(W - 1, a.z1); z++) for (let x = Math.max(0, a.x0); x <= Math.min(W - 1, a.x1); x++) shut[a.level][idx(x, z)] = 1;
  const ramps = def.ramps.filter((r) => {
    let hit = false;
    for (let z = r.z0; z <= r.z1 && !hit; z++) for (let x = r.x0; x <= r.x1 && !hit; x++) hit = !!(shut[0][idx(x, z)] || shut[1][idx(x, z)]);
    if (hit) for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) if (def.floors[0][z][x] === '^' || def.floors[1][z][x] === '^') { shut[0][idx(x, z)] = 1; shut[1][idx(x, z)] = 1; }
    return !hit;
  });
  const floors = def.floors.map((rows, level) => rows.map((row, z) => {
    let out = '';
    for (let x = 0; x < W; x++) {
      const c = row[x];
      if (!shut[level][idx(x, z)] || c === '~') { out += c; continue; }
      const edge = PASSABLE.has(c) && DIRS.some(([dx, dz]) => { const nx = x + dx, nz = z + dz; return nx >= 0 && nz >= 0 && nx < W && nz < W && !shut[level][idx(nx, nz)] && PASSABLE.has(rows[nz][nx]); });
      out += edge ? 'R' : '#';
    }
    return out;
  })) as [string[], string[]];
  const closedAt = (level: number, x: number, z: number) => shut[level][idx(Math.floor(x), Math.floor(z))] === 1;
  const fail = (what: string) => { throw new Error(`layout: ${what} fica fechado no tamanho ${SIZE_NAME[size]}`); };
  if (closedAt(0, def.spawn.x, def.spawn.z)) fail('o início');
  if (closedAt(0, def.exit.x, def.exit.z)) fail('a saída');
  if (def.exit2 && closedAt(0, def.exit2.x, def.exit2.z)) fail('a segunda saída');
  if (closedAt(def.monsterSpawn.level, def.monsterSpawn.x, def.monsterSpawn.z)) fail('o início do Carniceiro');
  if (def.infirmaryMedkit && closedAt(...def.infirmaryMedkit)) fail('o kit médico da enfermaria');
  const zones = def.zones.filter((zd) => {
    const cells = zd.cells ?? [];
    if (cells.length) return cells.some((i) => !shut[zd.level][i]);
    for (let z = zd.z0; z <= zd.z1; z++) for (let x = zd.x0; x <= zd.x1; x++) if (!shut[zd.level][idx(x, z)]) return true;
    return false;
  });
  const marks = Object.fromEntries(Object.entries(def.marks).filter(([, [l, x, z]]) => !shut[l][idx(x, z)]));
  return { ...def, floors, ramps, zones, marks };
}

/** Builds the map structure (no loot) from the text layout. Throws on malformed layouts, unless `problems`
 * is given: then each object problem is written there and the broken object is skipped (the editor draws half-made maps). */
export function parseLayout(def: LayoutDef, problems?: string[]): GameMap {
  const fail = (msg: string) => { if (!problems) throw new Error(msg); problems.push(msg); };
  const N = W * W;
  const map: GameMap = {
    cells: [new Uint8Array(N), new Uint8Array(N)], block: [new Uint8Array(N), new Uint8Array(N)],
    glass: [new Uint8Array(N), new Uint8Array(N)], paint: [new Uint8Array(N), new Uint8Array(N)], zoneOf: [new Int16Array(N).fill(-1), new Int16Array(N).fill(-1)],
    ramp: new Uint8Array(N), ramps: def.ramps.map((r) => ({ ...r })), marks: {}, doorways: [],
    visual: { seed: def.visualSeed ?? DEFAULT_VISUAL.seed, wear: def.wear ?? DEFAULT_VISUAL.wear, decals: (def.decals ?? []).map((d) => ({ ...d })) },
    zones: [], lockers: [], containers: [], pallets: [], windows: [], lamps: [], props: [],
    spawn: { x: def.spawn.x, z: def.spawn.z, y: 0, yaw: def.spawn.yaw },
    monsterSpawn: { x: def.monsterSpawn.x, z: def.monsterSpawn.z, y: def.monsterSpawn.level * H },
    exit: { ...def.exit },
  };
  // validate
  def.floors.forEach((rows, level) => {
    if (rows.length !== W) throw new Error(`layout: andar ${level} tem ${rows.length} linhas, esperado ${W}`);
    rows.forEach((row, z) => {
      if (row.length !== W) throw new Error(`layout: andar ${level}, linha ${z} tem ${row.length} caracteres, esperado ${W}`);
      for (let x = 0; x < W; x++) if (!KNOWN.has(row[x])) throw new Error(`layout: caractere '${row[x]}' desconhecido no andar ${level}, linha ${z}, coluna ${x}`);
    });
  });
  const ch = (level: number, x: number, z: number) => (x < 0 || z < 0 || x >= W || z >= W ? '#' : def.floors[level][z][x]);
  // ramps
  def.ramps.forEach((r, k) => {
    for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) {
      // a spiral is stair only where the layout draws '^' (its box also holds the landing and the core)
      if (r.kind === 'spiral' && def.floors[0][z][x] !== '^' && def.floors[1][z][x] !== '^') continue;
      map.ramp[idx(x, z)] = k + 1; map.cells[0][idx(x, z)] = VOID; map.cells[1][idx(x, z)] = VOID;
    }
  });
  // cells, blocks and objects
  for (let level = 0; level < 2; level++) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const c = ch(level, x, z), i = idx(x, z);
    if (c === '^') { if (!map.ramp[i]) throw new Error(`layout: '^' fora de rampa no andar ${level}, linha ${z}, coluna ${x}`); continue; }
    if (map.ramp[i]) continue;
    map.cells[level][i] = c === '#' ? SOLID : c === '~' ? VOID : FLOOR;
    if (c === 'g') map.glass[level][i] = 1;
    if (c === 'D') map.doorways.push({ level, cx: x, cz: z });
    if (c === '*' || c === '+') {
      const power = def.lampPower?.[`${level},${x},${z}`] ?? LAMP_POWER;
      map.lamps.push({ level, x: x + 0.5, z: z + 0.5, y: level * H + CEIL - 0.15, color: c === '+' ? COLD : WARM, power });
    }
    if (c === 'y') map.lamps.push({ level, x: x + 0.5, z: z + 0.5, y: level * H + POST_Y, color: COLD, power: POST_POWER });
    if (c === 'R') { map.block[level][i] = B_RUBBLE; map.props.push({ level, cx: x, cz: z, kind: 'rubble' }); }
    if (PROPS[c]) { map.block[level][i] = c === 's' || c === 'o' || c === 'v' ? B_TALL : B_PROP; map.props.push({ level, cx: x, cz: z, kind: PROPS[c] }); }
  }
  const open = (level: number, x: number, z: number) => x >= 0 && z >= 0 && x < W && z < W && (map.cells[level][idx(x, z)] === FLOOR || map.ramp[idx(x, z)] !== 0);
  const free = (level: number, x: number, z: number) => FLOORISH.has(ch(level, x, z)) && !map.ramp[idx(x, z)];
  for (let level = 0; level < 2; level++) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const c = ch(level, x, z), i = idx(x, z);
    if (c === 'L') {
      const fronts = DIRS.filter(([dx, dz]) => free(level, x + dx, z + dz));
      if (!fronts.length) { fail(`layout: armário sem chão na frente no andar ${level}, linha ${z}, coluna ${x}`); continue; }
      const [dx, dz] = fronts.find(([fx, fz]) => ch(level, x - fx, z - fz) === '#') ?? fronts[0];
      map.block[level][i] = B_LOCKER;
      map.lockers.push({ id: map.lockers.length, level, cx: x, cz: z, dx, dz, locked: false, lockUsed: false });
    } else if (c === 'c' || c === 'C') {
      map.block[level][i] = B_CONTAINER;
      map.containers.push({ id: map.containers.length, level, cx: x, cz: z, kind: c === 'c' ? 'gaveta' : 'armario', loot: null, searched: false, zone: -1 });
    } else if (c === 'W') {
      map.block[level][i] = B_WINDOW;
      map.windows.push({ id: map.windows.length, level, cx: x, cz: z, passX: open(level, x - 1, z) && open(level, x + 1, z) });
    } else if (c === 'P') {
      const startX = ch(level, x - 1, z) !== 'P', startZ = ch(level, x, z - 1) !== 'P';
      if (!startX || !startZ) continue;
      let lx = 0; while (ch(level, x + lx, z) === 'P') lx++;
      let lz = 0; while (ch(level, x, z + lz) === 'P') lz++;
      const alongX = lx >= lz, len = Math.max(lx, lz);
      if (len !== 2 || (lx > 1 && lz > 1)) { fail(`layout: barricada precisa de 2 células em linha (andar ${level}, linha ${z}, coluna ${x})`); continue; }
      const cells: [number, number][] = alongX ? [[x, z], [x + 1, z]] : [[x, z], [x, z + 1]];
      map.pallets.push({ id: map.pallets.length, level, cells, alongX, state: 'up' });
    }
  }
  // every P cell belongs to exactly one 2-cell barricade (catches L and T shapes)
  const claimed = new Set<string>();
  map.pallets = map.pallets.filter((pl) => {
    const keys = pl.cells.map(([x, z]) => `${pl.level},${x},${z}`), hit = pl.cells.find((_, k) => claimed.has(keys[k]));
    if (hit) { fail(`layout: barricadas se cruzam no andar ${pl.level}, linha ${hit[1]}, coluna ${hit[0]}`); return false; }
    keys.forEach((k) => claimed.add(k)); return true;
  });
  map.pallets.forEach((pl, k) => (pl.id = k));
  for (let level = 0; level < 2; level++) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    if (ch(level, x, z) !== 'P' || claimed.has(`${level},${x},${z}`)) continue;
    fail(`layout: barricada precisa de 2 células em linha (andar ${level}, linha ${z}, coluna ${x})`);
    // one message per stray group of P cells
    const stack = [[x, z]];
    while (stack.length) { const [sx, sz] = stack.pop()!, k = `${level},${sx},${sz}`; if (claimed.has(k) || ch(level, sx, sz) !== 'P') continue; claimed.add(k); for (const [dx, dz] of DIRS) stack.push([sx + dx, sz + dz]); }
  }
  // zones
  for (const d of def.zones) {
    const z: Zone = { id: map.zones.length, name: d.name, level: d.level, kind: d.kind, type: d.type, x0: d.x0, z0: d.z0, x1: d.x1, z1: d.z1, doors: [], free: [] };
    map.zones.push(z);
    if (d.cells) {
      // exact cells (maps from the editor): doorways are the 'D' cells next to the zone
      const own = new Set(d.cells);
      for (const i of d.cells) if (map.zoneOf[d.level][i] < 0) map.zoneOf[d.level][i] = z.id;
      if (d.kind !== 'room' && d.kind !== 'yard') continue;
      for (const i of d.cells) {
        const cx = i % W, cz = Math.floor(i / W);
        for (const [dx, dz] of DIRS) {
          const nx = cx + dx, nz = cz + dz;
          if (ch(d.level, nx, nz) !== 'D' || own.has(idx(nx, nz)) || z.doors.some((o) => o.cx === nx && o.cz === nz)) continue;
          z.doors.push({ cx: nx, cz: nz, ox: nx + dx, oz: nz + dz });
          map.zoneOf[d.level][idx(nx, nz)] = z.id;
        }
      }
      continue;
    }
    for (let cz = d.z0; cz <= d.z1; cz++) for (let cx = d.x0; cx <= d.x1; cx++) if (map.zoneOf[d.level][idx(cx, cz)] < 0) map.zoneOf[d.level][idx(cx, cz)] = z.id;
    if (d.kind !== 'room' && d.kind !== 'yard') continue;
    for (let cz = d.z0 - 1; cz <= d.z1 + 1; cz++) for (let cx = d.x0 - 1; cx <= d.x1 + 1; cx++) {
      const inside = cx >= d.x0 && cx <= d.x1 && cz >= d.z0 && cz <= d.z1;
      if (inside || ch(d.level, cx, cz) !== 'D') continue;
      const ox = cx < d.x0 ? cx - 1 : cx > d.x1 ? cx + 1 : cx, oz = cz < d.z0 ? cz - 1 : cz > d.z1 ? cz + 1 : cz;
      z.doors.push({ cx, cz, ox, oz });
      map.zoneOf[d.level][idx(cx, cz)] = z.id;
    }
  }
  for (const c of map.containers) c.zone = map.zoneOf[c.level][idx(c.cx, c.cz)];
  for (const z of map.zones) for (let cz = z.z0; cz <= z.z1; cz++) for (let cx = z.x0; cx <= z.x1; cx++) {
    const i = idx(cx, cz);
    if (map.cells[z.level][i] === FLOOR && map.block[z.level][i] === B_NONE && map.zoneOf[z.level][i] === z.id) z.free.push(i);
  }
  for (const l of def.extraLamps ?? []) map.lamps.push({ ...l });
  def.paint?.forEach((rows, level) => rows.forEach((row, z) => {
    for (let x = 0; x < Math.min(W, row.length); x++) if (row[x] !== ' ' && row[x] !== '.') map.paint[level][idx(x, z)] = row.charCodeAt(x);
  }));
  for (const [name, [level, x, z]] of Object.entries(def.marks)) map.marks[name] = { x: x + 0.5, y: level * H, z: z + 0.5 };
  return map;
}
