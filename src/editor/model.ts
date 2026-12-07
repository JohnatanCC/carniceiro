import { W, idx, isOpen, isSpiral, type Ramp, type ZoneKind, type GameMap } from '../sim/map';
import { decalById } from '../render/textureSet';
import { seedOf, type Wear, type DecalDef, type Face } from '../sim/visual';
import { fitDecal, spotKeys } from '../sim/decals';
import { MAX_KEYS } from '../net/room';
import { parseLayout, sizeLayout, SIZE_NAME, type LayoutDef, type ZoneDef, type SchoolSize, type Area } from '../sim/layout';
import { layoutJson } from '../sim/layoutJson';
import { DEFAULT_VISUAL } from '../sim/visual';
import { ESCOLA } from '../sim/layoutData';

/**
 * A map being edited. It is the game's cell grid (2 floors of W×W, see layoutData.ts for the characters) plus what
 * the editor adds: the lot size, a finish per cell, names for the rooms, and the start/exit/Carniceiro markers.
 * Every operation returns a new map, so undo is a stack of snapshots.
 */
export interface RegionMeta { level: number; x: number; z: number; name: string; kind: ZoneKind; type: string }
export interface EditMap {
  v: 2; name: string;
  /** the look (sim/visual.ts): seed of texture variations and automatic wear, how much wear, decals placed by hand */
  visualSeed: number; wear: Wear; decals: DecalDef[];
  /** lot side in cells (cells outside stay solid ground) and number of floors */
  size: number; floors: 1 | 2;
  grid: [string[], string[]];
  /** finish id per cell, ' ' = default (finishes.ts) */
  paint: [string[], string[]];
  ramps: Ramp[];
  regions: RegionMeta[];
  /** "level,x,z" → lamp power */
  lampPower: Record<string, number>;
  spawn: { x: number; z: number; yaw: number } | null;
  monster: { level: number; x: number; z: number } | null;
  /** wall cell of the ground floor that holds the exit door */
  exit: { cx: number; cz: number } | null;
  /** what the editor carries back to the game untouched (the school's), plus the wings closed per size (Tamanho) */
  keep?: Keep;
}
export type Keep = Pick<LayoutDef, 'exit2' | 'infirmaryMedkit' | 'closed' | 'extraLamps'> & { marks?: LayoutDef['marks'] };
export type Cell = [x: number, z: number];

const SOLIDISH = new Set(['#', '~', 'D', 'W']);
/** characters that need floor under them (furniture, interactive objects, lamps, decor) */
export const FLOOR_ITEMS = new Set(['L', 'c', 'C', 'R', 'g', '*', '+', 'k', 't', 's', 'b', 'B', 'p', 'o', 'f', 'y', 'x', 'h', 'a', 'q', 'z', 'n', 'v', 'e', 'i']);
/** characters that go in a wall */
export const WALL_ITEMS = new Set(['D', 'W']);
const DIRS: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const row = (ch: string) => ch.repeat(W);

export function blankMap(name: string, size: number, floors: 1 | 2): EditMap {
  return {
    v: 2, name, size: Math.min(W, size), floors,
    visualSeed: 1 + Math.floor(Math.random() * 2147483646), wear: 'pouco', decals: [],
    grid: [Array.from({ length: W }, () => row('#')), Array.from({ length: W }, () => row('#'))],
    paint: [Array.from({ length: W }, () => row(' ')), Array.from({ length: W }, () => row(' '))],
    ramps: [], regions: [], lampPower: {}, spawn: null, monster: null, exit: null,
  };
}
/** Any game layout as an editable map, losing nothing: what the editor cannot edit rides along in `keep`. */
export function fromLayout(def: LayoutDef, name: string): EditMap {
  const grid = def.floors.map((rows) => [...rows]) as [string[], string[]];
  const regions: RegionMeta[] = def.zones.map((z) => {
    // anchor each named zone on one of its open cells
    const cells = z.cells ?? [];
    for (const i of cells) { const cx = i % W, cz = Math.floor(i / W); if (!SOLIDISH.has(grid[z.level][cz][cx])) return { level: z.level, x: cx, z: cz, name: z.name, kind: z.kind, type: z.type }; }
    for (let cz = z.z0; cz <= z.z1; cz++) for (let cx = z.x0; cx <= z.x1; cx++) if (!SOLIDISH.has(grid[z.level][cz][cx])) return { level: z.level, x: cx, z: cz, name: z.name, kind: z.kind, type: z.type };
    return null;
  }).filter((r): r is RegionMeta => r !== null);
  const paint = [0, 1].map((l) => Array.from({ length: W }, (_, z) => (def.paint?.[l]?.[z] ?? '').replace(/\./g, ' ').padEnd(W, ' ').slice(0, W))) as [string[], string[]];
  const keep: Keep = {};
  if (Object.keys(def.marks).length) keep.marks = JSON.parse(JSON.stringify(def.marks));
  if (def.exit2) keep.exit2 = { ...def.exit2 };
  if (def.infirmaryMedkit) keep.infirmaryMedkit = [...def.infirmaryMedkit];
  if (def.closed) keep.closed = JSON.parse(JSON.stringify(def.closed));
  if (def.extraLamps?.length) keep.extraLamps = def.extraLamps.map((l) => ({ ...l, color: [...l.color] as [number, number, number] }));
  return {
    v: 2, name, size: W, floors: grid[1].some((r) => /[^#]/.test(r)) ? 2 : 1,
    visualSeed: def.visualSeed ?? DEFAULT_VISUAL.seed, wear: def.wear ?? DEFAULT_VISUAL.wear, decals: (def.decals ?? []).map((d) => ({ ...d })),
    grid, paint, ramps: def.ramps.map((r) => ({ ...r })), regions, lampPower: { ...def.lampPower },
    spawn: { x: Math.floor(def.spawn.x), z: Math.floor(def.spawn.z), yaw: def.spawn.yaw },
    monster: { level: def.monsterSpawn.level, x: Math.floor(def.monsterSpawn.x), z: Math.floor(def.monsterSpawn.z) },
    exit: { cx: def.exit.cx, cz: def.exit.cz }, keep,
  };
}
/** The school as a starting point: 'walls' keeps walls, doors, windows, stairs and the closed wings; 'full' keeps everything. */
export function fromSchool(mode: 'walls' | 'full', name = mode === 'full' ? 'Escola — cópia' : 'Escola — planta'): EditMap {
  const m = fromLayout(ESCOLA, name);
  if (mode === 'full') return m;
  const strip = (c: string) => (c === '#' || c === '~' || c === 'D' || c === 'W' || c === '^' ? c : '.');
  const grid = m.grid.map((rows) => rows.map((r) => [...r].map(strip).join(''))) as [string[], string[]];
  return { ...m, grid, lampPower: {}, keep: { exit2: m.keep?.exit2, closed: m.keep?.closed } };
}

export const cell = (m: EditMap, level: number, x: number, z: number): string => (x < 0 || z < 0 || x >= W || z >= W ? '#' : m.grid[level][z][x]);
export const inLot = (m: EditMap, x: number, z: number) => x >= 0 && z >= 0 && x < m.size && z < m.size;
const isFloor = (c: string) => !SOLIDISH.has(c) && c !== '^';

/** Writes characters into one layer ('grid' or 'paint'); copies only the touched rows. */
function write(m: EditMap, layer: 'grid' | 'paint', level: number, cells: Cell[], ch: string | ((old: string, x: number, z: number) => string | null)): EditMap {
  const rows = [...m[layer][level]], byRow = new Map<number, string[]>();
  let changed = false;
  for (const [x, z] of cells) {
    if (!inLot(m, x, z)) continue;
    const r = byRow.get(z) ?? [...rows[z]];
    const next = typeof ch === 'string' ? ch : ch(r[x], x, z);
    if (next === null || next === r[x]) continue;
    r[x] = next; byRow.set(z, r); changed = true;
  }
  if (!changed) return m;
  for (const [z, r] of byRow) rows[z] = r.join('');
  const both = [...m[layer]] as [string[], string[]]; both[level] = rows;
  return { ...m, [layer]: both };
}

export function rectCells(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [];
  for (let z = Math.min(a[1], b[1]); z <= Math.max(a[1], b[1]); z++) for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) out.push([x, z]);
  return out;
}
/** Straight wall line from a along its longer axis. */
export function lineCells(a: Cell, b: Cell): Cell[] {
  const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  return horiz ? rectCells(a, [b[0], a[1]]) : rectCells(a, [a[0], b[1]]);
}
const clampCell = (m: EditMap, [x, z]: Cell): Cell => [Math.max(0, Math.min(m.size - 1, x)), Math.max(0, Math.min(m.size - 1, z))];
export function roomOutline(m: EditMap, a: Cell, b: Cell): { wall: Cell[]; inside: Cell[] } {
  const [x0, z0] = clampCell(m, [Math.min(a[0], b[0]), Math.min(a[1], b[1])]), [x1, z1] = clampCell(m, [Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
  const wall: Cell[] = [], inside: Cell[] = [];
  for (const c of rectCells([x0, z0], [x1, z1])) (c[0] === x0 || c[0] === x1 || c[1] === z0 || c[1] === z1 ? wall : inside).push(c);
  return { wall, inside };
}

// ── walls and floors ──
export const drawWall = (m: EditMap, level: number, a: Cell, b: Cell) => clearMarkers(write(m, 'grid', level, lineCells(a, b), (old) => (old === '^' ? null : '#')), level);
export function drawRoom(m: EditMap, level: number, a: Cell, b: Cell): EditMap {
  const { wall, inside } = roomOutline(m, a, b);
  let out = write(m, 'grid', level, wall, (old) => (old === '^' ? null : '#'));
  out = write(out, 'grid', level, inside, (old) => (old === '#' || old === '~' ? '.' : null));
  return clearMarkers(out, level);
}
export const eraseWalls = (m: EditMap, level: number, cells: Cell[]) => write(m, 'grid', level, cells, (old) => (old === '#' || old === 'D' || old === 'W' ? '.' : null));
export const paintWalls = (m: EditMap, level: number, cells: Cell[], id: string) => write(m, 'paint', level, cells.filter(([x, z]) => cell(m, level, x, z) === '#'), id);
export const paintFloor = (m: EditMap, level: number, cells: Cell[], id: string) => write(m, 'paint', level, cells.filter(([x, z]) => isFloor(cell(m, level, x, z))), id);
export function fillRegion(m: EditMap, level: number, x: number, z: number, id: string): EditMap {
  const r = detectRegions(m, level).find((g) => g.cells.includes(idx(x, z)));
  return r ? paintFloor(m, level, r.cells.map((i) => [i % W, Math.floor(i / W)] as Cell), id) : m;
}
export const removeFloor = (m: EditMap, level: number, cells: Cell[]) => clearMarkers(write(m, 'grid', level, cells, (old) => (old === '^' ? null : '#')), level);

/** Drops markers that no longer stand on a valid cell. */
function clearMarkers(m: EditMap, level: number): EditMap {
  let out = m;
  if (level === 0 && m.spawn && !isFloor(cell(m, 0, m.spawn.x, m.spawn.z))) out = { ...out, spawn: null };
  if (m.monster && m.monster.level === level && !isFloor(cell(m, level, m.monster.x, m.monster.z))) out = { ...out, monster: null };
  if (level === 0 && m.exit && exitFront(m, m.exit.cx, m.exit.cz) === null) out = { ...out, exit: null };
  return out;
}

// ── objects ──
export interface PlaceOpts { alongX?: boolean; rise?: 1 | -1 }
export const RAMP_LEN = 8, RAMP_W = 2;
export function rampCells(x: number, z: number): Cell[] { return rectCells([x, z], [x + RAMP_LEN - 1, z + RAMP_W - 1]); }
export function canPlace(m: EditMap, level: number, x: number, z: number, ch: string, o: PlaceOpts = {}): boolean {
  if (!inLot(m, x, z)) return false;
  const c = cell(m, level, x, z);
  if (WALL_ITEMS.has(ch)) return c === '#' || WALL_ITEMS.has(c);
  if (ch === 'P') { const [ox, oz] = o.alongX === false ? [0, 1] : [1, 0]; return isFloor(c) && inLot(m, x + ox, z + oz) && isFloor(cell(m, level, x + ox, z + oz)); }
  if (ch === '^') return m.floors === 2 && rampCells(x, z).every(([cx, cz]) => inLot(m, cx, cz) && isFloor(cell(m, 0, cx, cz)));
  if (ch === '~') return level === 1 && (isFloor(c) || c === '#');
  return isFloor(c);
}
export function place(m: EditMap, level: number, x: number, z: number, ch: string, o: PlaceOpts = {}): EditMap {
  if (!canPlace(m, level, x, z, ch, o)) return m;
  if (ch === 'P') { const [ox, oz] = o.alongX === false ? [0, 1] : [1, 0]; return write(m, 'grid', level, [[x, z], [x + ox, z + oz]], 'P'); }
  if (ch === '^') {
    const cells = rampCells(x, z), z1 = z + RAMP_W - 1;
    const openRow = (rz: number) => cells.filter(([cx]) => isFloor(cell(m, 0, cx, rz))).length;
    const closeZ = openRow(z - 1) > openRow(z1 + 1) ? z : z1 + 1;
    let out = write(write(m, 'grid', 0, cells, '^'), 'grid', 1, cells, '^');
    out = { ...out, ramps: [...out.ramps, { x0: x, z0: z, x1: x + RAMP_LEN - 1, z1, rise: o.rise ?? 1, closeZ }] };
    return out;
  }
  if (ch === '*' || ch === '+' || ch === 'y') return write(m, 'grid', level, [[x, z]], ch);
  return clearMarkers(write(m, 'grid', level, [[x, z]], ch), level);
}
/** The stairway on a cell (-1: none); a spiral only on its '^' cells (its box also holds the landing and the core). */
export function rampAt(m: EditMap, x: number, z: number): number {
  return m.ramps.findIndex((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && (!isSpiral(r) || cell(m, 0, x, z) === '^' || cell(m, 1, x, z) === '^'));
}
/** Removes what stands on the cell: an object (floor stays), a stairway (whole), a marker. Walls stay (Paredes tab). */
export function erase(m: EditMap, level: number, x: number, z: number): EditMap {
  const r = rampAt(m, x, z);
  // the spiral (the CT tower) is not made in the editor, so it is not unmade there either
  if (r >= 0 && isSpiral(m.ramps[r])) return m;
  if (r >= 0) {
    const ramp = m.ramps[r], cells = rectCells([ramp.x0, ramp.z0], [ramp.x1, ramp.z1]);
    const out = write(write(m, 'grid', 0, cells, '.'), 'grid', 1, cells, '.');
    return { ...out, ramps: m.ramps.filter((_, k) => k !== r) };
  }
  if (level === 0 && m.spawn && m.spawn.x === x && m.spawn.z === z) return { ...m, spawn: null };
  if (m.monster && m.monster.level === level && m.monster.x === x && m.monster.z === z) return { ...m, monster: null };
  if (level === 0 && m.exit && m.exit.cx === x && m.exit.cz === z) return { ...m, exit: null };
  const c = cell(m, level, x, z);
  if (c === 'D' || c === 'W') return write(m, 'grid', level, [[x, z]], '#');
  if (c === 'P') {
    // the whole barricade
    const cells: Cell[] = [[x, z], ...DIRS.map(([dx, dz]) => [x + dx, z + dz] as Cell).filter(([cx, cz]) => cell(m, level, cx, cz) === 'P')];
    return write(m, 'grid', level, cells, '.');
  }
  if (c === '~' || FLOOR_ITEMS.has(c)) {
    const lp = { ...m.lampPower }; delete lp[`${level},${x},${z}`];
    return { ...write(m, 'grid', level, [[x, z]], '.'), lampPower: lp };
  }
  return m;
}
export const setSpawn = (m: EditMap, x: number, z: number, yaw = m.spawn?.yaw ?? 0): EditMap => (inLot(m, x, z) && isFloor(cell(m, 0, x, z)) ? { ...m, spawn: { x, z, yaw } } : m);
export const setMonster = (m: EditMap, level: number, x: number, z: number): EditMap => (inLot(m, x, z) && isFloor(cell(m, level, x, z)) ? { ...m, monster: { level, x, z } } : m);
/** The floor cell in front of an exit placed on wall cell (cx, cz), or null when there is no single one. */
export function exitFront(m: EditMap, cx: number, cz: number): Cell | null {
  if (cell(m, 0, cx, cz) !== '#') return null;
  const fronts = DIRS.map(([dx, dz]) => [cx + dx, cz + dz] as Cell).filter(([x, z]) => isFloor(cell(m, 0, x, z)));
  return fronts.length === 1 ? fronts[0] : null;
}
export const setExit = (m: EditMap, cx: number, cz: number): EditMap => (inLot(m, cx, cz) && exitFront(m, cx, cz) ? { ...m, exit: { cx, cz } } : m);
export const setLampPower = (m: EditMap, level: number, x: number, z: number, power: number): EditMap => ({ ...m, lampPower: { ...m.lampPower, [`${level},${x},${z}`]: power } });

// ── rooms ──
export interface Region { id: number; level: number; cells: number[]; x0: number; z0: number; x1: number; z1: number; name: string; kind: ZoneKind; type: string; meta: RegionMeta | null }
export const ROOM_TYPES: [string, string][] = [['class', 'Sala de aula'], ['office', 'Sala dos professores'], ['hall', 'Salão'], ['library', 'Biblioteca'], ['lab', 'Laboratório'], ['music', 'Sala de música'], ['locker', 'Vestiário'], ['infirmary', 'Enfermaria'], ['reception', 'Recepção'], ['lobby', 'Saguão'], ['storage', 'Depósito'], ['toilet', 'Banheiro']];
export const KIND_NAMES: Record<ZoneKind, string> = { room: 'Sala', corridor: 'Corredor', yard: 'Pátio', stairs: 'Escada' };

/** Rooms as the player sees them: open cells joined up to walls, doorways and windows. */
export function detectRegions(m: EditMap, level: number): Region[] {
  const seen = new Uint8Array(W * W), out: Region[] = [], count: Record<string, number> = {};
  for (let z0 = 0; z0 < m.size; z0++) for (let x0 = 0; x0 < m.size; x0++) {
    if (seen[idx(x0, z0)] || !openForRegion(m, level, x0, z0)) continue;
    const cells: number[] = [], stack: Cell[] = [[x0, z0]];
    seen[idx(x0, z0)] = 1;
    let bx0 = x0, bz0 = z0, bx1 = x0, bz1 = z0, ramp = false, sky = 0;
    while (stack.length) {
      const [x, z] = stack.pop()!; cells.push(idx(x, z));
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z);
      if (cell(m, level, x, z) === '^') ramp = true;
      if (level === 0 && m.floors === 2 && cell(m, 1, x, z) === '~') sky++;
      for (const [dx, dz] of DIRS) {
        const nx = x + dx, nz = z + dz;
        if (!inLot(m, nx, nz) || seen[idx(nx, nz)] || !openForRegion(m, level, nx, nz)) continue;
        seen[idx(nx, nz)] = 1; stack.push([nx, nz]);
      }
    }
    cells.sort((a, b) => a - b);
    const meta = m.regions.find((r) => r.level === level && cells.includes(idx(r.x, r.z))) ?? null;
    const w = bx1 - bx0 + 1, h = bz1 - bz0 + 1;
    // long and thin, or a ring/L of passages, reads as a corridor
    const thin = Math.min(w, h) <= 4 && Math.max(w, h) >= 3 * Math.min(w, h);
    const auto: ZoneKind = ramp ? 'stairs' : sky > cells.length * 0.6 ? 'yard' : thin || cells.length < w * h * 0.5 ? 'corridor' : 'room';
    const kind = meta?.kind ?? auto;
    count[kind] = (count[kind] ?? 0) + 1;
    const name = meta?.name ?? (kind === 'yard' && count[kind] === 1 ? 'Pátio' : `${KIND_NAMES[kind]} ${count[kind]}`);
    const type = meta?.type ?? (kind === 'room' ? 'class' : kind);
    out.push({ id: out.length, level, cells, x0: bx0, z0: bz0, x1: bx1, z1: bz1, name, kind, type, meta });
  }
  return out;
}
function openForRegion(m: EditMap, level: number, x: number, z: number): boolean {
  const c = cell(m, level, x, z);
  return !SOLIDISH.has(c);
}
export function setRegionMeta(m: EditMap, r: Region, patch: Partial<Pick<RegionMeta, 'name' | 'kind' | 'type'>>): EditMap {
  const anchor = r.meta ?? { level: r.level, x: r.cells[0] % W, z: Math.floor(r.cells[0] / W), name: r.name, kind: r.kind, type: r.type };
  const next = { ...anchor, ...patch };
  if (patch.kind && !patch.type) next.type = patch.kind === 'room' ? (ROOM_TYPES.some(([t]) => t === anchor.type) ? anchor.type : 'class') : patch.kind;
  const others = m.regions.filter((g) => !(g.level === r.level && r.cells.includes(idx(g.x, g.z))));
  return { ...m, regions: [...others, next] };
}

// ── wear decals ──
// a decal fits by the game's own rules (sim/decals.ts), so the editor reads the map as the game will
const games = new WeakMap<EditMap, GameMap>();
const gameOf = (m: EditMap) => { let g = games.get(m); if (!g) { g = parseLayout(toLayout(m), []); games.set(m, g); } return g; };
const spotsOf = (g: GameMap, d: DecalDef) => { const fit = fitDecal(g, d); return fit ? spotKeys(g, d, fit.cells) : [`${d.level}:x:${idx(d.x, d.z)}`]; };
/** Sticks a decal on the map, in place of any it covers; the map stays as it is when the decal does not fit there. */
export function placeDecal(m: EditMap, d: DecalDef): EditMap {
  const g = gameOf(m), fit = fitDecal(g, d);
  if (!fit) return m;
  const mine = new Set(spotKeys(g, d, fit.cells));
  return { ...m, decals: [...m.decals.filter((o) => !spotsOf(g, o).some((k) => mine.has(k))), { ...d }] };
}
/** Index of the hand-placed decal over cell (x, z) of a level (on its floor, ceiling or walls), or -1. */
export function decalAt(m: EditMap, level: number, x: number, z: number, face?: Face): number {
  const g = gameOf(m), at = idx(x, z);
  for (let k = m.decals.length - 1; k >= 0; k--) {
    const d = m.decals[k];
    if (d.level !== level || (face && d.face !== face)) continue;
    const cells = fitDecal(g, d)?.cells ?? [idx(d.x, d.z)];
    if (cells.includes(at)) return k;
  }
  return -1;
}
/** Index of the decal at the same place (level, cell, face) as `d`, or -1: a selection that survives undo and reordering. */
export const decalIndex = (m: EditMap, d: Pick<DecalDef, 'level' | 'x' | 'z' | 'face'>): number =>
  m.decals.findIndex((o) => o.level === d.level && o.x === d.x && o.z === d.z && o.face === d.face);
export function eraseDecal(m: EditMap, level: number, x: number, z: number, face?: Face): EditMap {
  const k = decalAt(m, level, x, z, face);
  return k < 0 ? m : { ...m, decals: m.decals.filter((_, i) => i !== k) };
}
export const setWear = (m: EditMap, wear: Wear): EditMap => (m.wear === wear ? m : { ...m, wear });
/** Floor cell → the face of its wall on that side: a wall north of the floor cell is its 'n' face. */
const SIDES: { dx: number; dz: number; face: Exclude<Face, 'chao' | 'teto'> }[] = [{ dx: 0, dz: -1, face: 'n' }, { dx: 0, dz: 1, face: 's' }, { dx: 1, dz: 0, face: 'l' }, { dx: -1, dz: 0, face: 'o' }];
/**
 * Where a click puts a decal: (fx, fz) is the pointer inside cell (x, z). A wall cell takes it on its face toward the
 * nearest floor cell; on a floor cell a wall decal goes to the wall nearer than 0.35 m, a floor or ceiling one right there.
 * A wide decal slides back along the wall (or the floor) until it fits; null when there is nowhere to stick it.
 */
export function aimDecal(m: EditMap, level: number, x: number, z: number, fx: number, fz: number, id: string): DecalDef | null {
  const t = decalById(id), g = gameOf(m);
  if (!t) return null;
  const open = (cx: number, cz: number) => isOpen(g, level, cx, cz);
  const base = { level, id, rot: 0 as const, flip: false, scale: 1 };
  const tryAll = (list: DecalDef[]) => list.find((d) => fitDecal(g, d)) ?? null;
  const wc = Math.max(1, Math.ceil(t.w / 32 - 0.01)), hc = Math.max(1, Math.ceil(t.h / 32 - 0.01));
  if (t.where === 'chao' || t.where === 'teto') {
    if (!open(x, z)) return null;
    const out: DecalDef[] = [];
    for (let oz = 0; oz < hc; oz++) for (let ox = 0; ox < wc; ox++) out.push({ ...base, x: x - ox, z: z - oz, face: t.where });
    return tryAll(out);
  }
  let fx0 = x, fz0 = z, side: (typeof SIDES)[number] | undefined;
  if (cell(m, level, x, z) === '#') {
    // the floor cell next to the wall that is nearest to the pointer
    const px = x + fx, pz = z + fz;
    const near = SIDES.map((s) => ({ s, cx: x - s.dx, cz: z - s.dz })).filter((c) => open(c.cx, c.cz))
      .sort((a, b) => Math.hypot(a.cx + 0.5 - px, a.cz + 0.5 - pz) - Math.hypot(b.cx + 0.5 - px, b.cz + 0.5 - pz))[0];
    if (!near) return null;
    side = near.s; fx0 = near.cx; fz0 = near.cz;
  } else {
    if (!open(x, z)) return null;
    const edge: Record<string, number> = { n: fz, s: 1 - fz, l: 1 - fx, o: fx };
    side = SIDES.filter((s) => edge[s.face] < 0.35 && !open(x + s.dx, z + s.dz)).sort((a, b) => edge[a.face] - edge[b.face])[0];
    if (!side) return null;
  }
  const ax = side.dx === 0 ? 1 : 0, az = 1 - ax;
  return tryAll(Array.from({ length: wc }, (_, k) => ({ ...base, x: fx0 - ax * k, z: fz0 - az * k, face: side!.face })));
}

// ── to the game ──
export function toLayout(m: EditMap): LayoutDef {
  const levels = m.floors === 2 ? [0, 1] : [0];
  const zones: ZoneDef[] = levels.flatMap((level) => detectRegions(m, level).map((r) => ({ level, name: r.name, kind: r.kind, type: r.type, x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, cells: r.cells })));
  const front = m.exit ? exitFront(m, m.exit.cx, m.exit.cz) : null;
  const sp = m.spawn ?? { x: 1, z: 1, yaw: 0 }, mo = m.monster ?? { level: 0, x: 1, z: 1 };
  return {
    floors: [m.grid[0], m.floors === 2 ? m.grid[1] : Array.from({ length: W }, () => row('#'))],
    paint: [m.paint[0], m.paint[1]],
    visualSeed: m.visualSeed, wear: m.wear, decals: m.decals.map((d) => ({ ...d })),
    zones, ramps: m.ramps.map((r) => ({ ...r })), marks: { ...(m.keep?.marks ?? {}) }, lampPower: { ...m.lampPower },
    ...(m.keep?.exit2 && { exit2: { ...m.keep.exit2 } }),
    ...(m.keep?.infirmaryMedkit && { infirmaryMedkit: [...m.keep.infirmaryMedkit] as [number, number, number] }),
    ...(m.keep?.closed && { closed: JSON.parse(JSON.stringify(m.keep.closed)) }),
    ...(m.keep?.extraLamps && { extraLamps: m.keep.extraLamps.map((l) => ({ ...l })) }),
    spawn: { x: sp.x + 0.5, z: sp.z + 0.5, yaw: sp.yaw },
    monsterSpawn: { level: mo.level, x: mo.x + 0.5, z: mo.z + 0.5 },
    exit: m.exit && front ? { x: front[0] + 0.5, z: front[1] + 0.5, cx: m.exit.cx, cz: m.exit.cz } : { x: 1.5, z: 1.5, cx: 1, cz: 0 },
  };
}

/** The map as the game file (EXPORTAR): one row of the plan per line. */
export const exportJson = (m: EditMap): string => layoutJson(toLayout(m));
/** The map as one size plays it: closed wings walled, rubble in their doors, their stairs gone (sim/layout.ts sizeLayout). */
export function sized(m: EditMap, size: SchoolSize): EditMap {
  if (size === 'grande' || !m.keep?.closed?.[size]?.length) return m;
  const d = sizeLayout(toLayout(m), size);
  return { ...m, grid: [d.floors[0], m.floors === 2 ? d.floors[1] : m.grid[1]], ramps: d.ramps };
}
/** Closes a rectangle in one size (grande has none). */
export function closeArea(m: EditMap, size: SchoolSize, a: Area): EditMap {
  if (size === 'grande') return m;
  const lo = (u: number, v: number) => Math.max(0, Math.min(u, v)), hi = (u: number, v: number) => Math.min(m.size - 1, Math.max(u, v));
  const r: Area = { level: a.level, x0: lo(a.x0, a.x1), z0: lo(a.z0, a.z1), x1: hi(a.x0, a.x1), z1: hi(a.z0, a.z1) };
  if (r.x0 > r.x1 || r.z0 > r.z1) return m; // wholly outside the lot
  const closed = { ...(m.keep?.closed ?? {}) };
  closed[size] = [...(closed[size] ?? []), r];
  return { ...m, keep: { ...m.keep, closed } };
}
/** Opens again the last closed rectangle of that size that holds the cell (the map itself when none does). */
export function openAreaAt(m: EditMap, size: SchoolSize, level: number, x: number, z: number): EditMap {
  if (size === 'grande') return m;
  const list = m.keep?.closed?.[size] ?? [];
  let k = -1; list.forEach((a, i) => { if (a.level === level && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) k = i; });
  if (k < 0) return m;
  return { ...m, keep: { ...m.keep, closed: { ...m.keep!.closed, [size]: list.filter((_, i) => i !== k) } } };
}

export interface Problem { level: 'erro' | 'aviso'; msg: string; at?: { level: number; x: number; z: number } }
const WALKABLE_BLOCKERS = new Set(['L', 'c', 'C', 'R', 'k', 't', 's', 'b', 'B', 'p', 'o', 'f', 'y', 'x', 'h', 'a', 'q', 'z', 'n', 'v', 'e', 'i']);
/** What the TESTAR button checks: the markers, 3 key containers, objects the game can build, and that it is all reachable. */
export function validate(m: EditMap, size: SchoolSize = 'grande'): Problem[] {
  if (size !== 'grande') {
    let s: EditMap;
    try { s = sized(m, size); } catch (e) { return [{ level: 'erro', msg: (e as Error).message.replace(/^layout: /, '').replace(/^./, (c) => c.toUpperCase()) + ' (aba Jogo, ou abra a ala).' }]; }
    return validate(s);
  }
  const out: Problem[] = [];
  if (!m.spawn) out.push({ level: 'erro', msg: 'Falta o ponto de início do jogador (aba Jogo).' });
  if (!m.exit) out.push({ level: 'erro', msg: 'Falta a saída: ponha numa parede do térreo com chão de um lado (aba Jogo).' });
  if (!m.monster) out.push({ level: 'erro', msg: 'Falta o ponto de partida do Carniceiro (aba Jogo).' });
  const levels = m.floors === 2 ? [0, 1] : [0];
  const containers: { level: number; x: number; z: number }[] = [];
  let lockers = 0;
  for (const level of levels) for (let z = 0; z < m.size; z++) for (let x = 0; x < m.size; x++) {
    const c = cell(m, level, x, z);
    if (c === 'c' || c === 'C') containers.push({ level, x, z });
    if (c === 'L') lockers++;
  }
  if (containers.length < 3) out.push({ level: 'erro', msg: `Faltam gavetas ou armários de busca para as 3 chaves: há ${containers.length} de 3 (aba Interativos).` });
  const med = m.keep?.infirmaryMedkit;
  if (med && !'cC'.includes(cell(m, med[0], med[1], med[2]))) out.push({ level: 'erro', msg: `O kit médico fixo da enfermaria fica numa gaveta em ${med[1]},${med[2]} (andar ${med[0]}): ponha uma gaveta ou armário de busca lá.`, at: { level: med[0], x: med[1], z: med[2] } });
  if (!lockers) out.push({ level: 'aviso', msg: 'Nenhum armário do Carniceiro: ele não terá onde se esconder, nem você.' });
  const problems: string[] = [];
  parseLayout(toLayout(m), problems);
  for (const p of problems) {
    const g = /andar (\d+), linha (\d+), coluna (\d+)/.exec(p);
    out.push({ level: 'erro', msg: p.replace(/^layout: /, '').replace(/^./, (s) => s.toUpperCase()) + '.', at: g ? { level: +g[1], x: +g[3], z: +g[2] } : undefined });
  }
  if (m.spawn) {
    const reach = reachable(m);
    const at = (level: number, x: number, z: number) => reach[level][idx(x, z)] === 1;
    const near = (level: number, x: number, z: number) => DIRS.some(([dx, dz]) => at(level, x + dx, z + dz));
    const front = m.exit && exitFront(m, m.exit.cx, m.exit.cz);
    if (front && !at(0, front[0], front[1])) out.push({ level: 'erro', msg: 'A saída não se alcança a partir do início.', at: { level: 0, x: m.exit!.cx, z: m.exit!.cz } });
    const ok = containers.filter((c) => near(c.level, c.x, c.z)).length;
    if (containers.length >= 3 && ok < 3) out.push({ level: 'erro', msg: `Só ${ok} gavetas/armários de busca se alcançam do início; as 3 chaves precisam de 3.` });
    // a school with sizes is the multiplayer map: a match can ask for MAX_KEYS keys plus 3 medkits
    const need = MAX_KEYS + 3;
    if (m.keep?.closed && ok >= 3 && ok < need) out.push({ level: 'erro', msg: `Só ${ok} gavetas/armários de busca se alcançam; uma partida de ${MAX_KEYS} chaves precisa de ${need} (aba Interativos).` });
    if (m.monster && !at(m.monster.level, m.monster.x, m.monster.z)) out.push({ level: 'aviso', msg: 'O Carniceiro começa num lugar que não se liga ao início.', at: { ...m.monster } });
  }
  return out;
}
/** validate for the three sizes of a school (just the map, for one without closed wings), each message led by its size. */
export function validateSizes(m: EditMap): Problem[] {
  if (!m.keep?.closed) return validate(m);
  const out: Problem[] = [], seen = new Set<string>();
  for (const size of ['grande', 'medio', 'pequeno'] as SchoolSize[]) for (const p of validate(m, size)) {
    const key = p.level + p.msg; if (seen.has(key)) continue; seen.add(key);
    out.push({ ...p, msg: `${SIZE_NAME[size].replace(/^./, (c) => c.toUpperCase())}: ${p.msg}` });
  }
  return out;
}
/** Cells the player can walk to from the start (doorways, windows and barricades pass; stairs join the floors). */
export function reachable(m: EditMap): [Uint8Array, Uint8Array] {
  const r: [Uint8Array, Uint8Array] = [new Uint8Array(W * W), new Uint8Array(W * W)];
  if (!m.spawn) return r;
  const walk = (level: number, x: number, z: number) => {
    if (!inLot(m, x, z) || (level === 1 && m.floors === 1)) return false;
    const c = cell(m, level, x, z);
    return c !== '#' && c !== '~' && !WALKABLE_BLOCKERS.has(c);
  };
  const stack: [number, number, number][] = [[0, m.spawn.x, m.spawn.z]];
  r[0][idx(m.spawn.x, m.spawn.z)] = 1;
  while (stack.length) {
    const [level, x, z] = stack.pop()!;
    const next: [number, number, number][] = DIRS.map(([dx, dz]) => [level, x + dx, z + dz]);
    if (cell(m, level, x, z) === '^') next.push([1 - level, x, z]);
    for (const [l, nx, nz] of next) if (walk(l, nx, nz) && !r[l][idx(nx, nz)]) { r[l][idx(nx, nz)] = 1; stack.push([l, nx, nz]); }
  }
  return r;
}

/** Undo/redo as a stack of map snapshots. */
export class History {
  private past: EditMap[] = []; private future: EditMap[] = [];
  constructor(public now: EditMap, private limit = 200) {}
  push(next: EditMap) { if (next === this.now) return; this.past.push(this.now); if (this.past.length > this.limit) this.past.shift(); this.now = next; this.future = []; }
  undo() { const p = this.past.pop(); if (p) { this.future.push(this.now); this.now = p; } }
  redo() { const f = this.future.pop(); if (f) { this.past.push(this.now); this.now = f; } }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

/** Where a cell is from the middle of the lot, in words: "3 m ao norte, 5 m a leste do meio" (north is −Z, as on the Planta view). */
export function fromMiddle([x, z]: Cell, size: number): string {
  const m = size / 2, dx = x + 0.5 - m, dz = z + 0.5 - m, p: string[] = [];
  if (Math.abs(dz) >= 1) p.push(`${Math.floor(Math.abs(dz))} m ${dz < 0 ? 'ao norte' : 'ao sul'}`);
  if (Math.abs(dx) >= 1) p.push(`${Math.floor(Math.abs(dx))} m ${dx < 0 ? 'a oeste' : 'a leste'}`);
  return p.length ? p.join(', ') + ' do meio' : 'no meio';
}

/** A saved map in any older format, brought up to the current one (v1 had no look: seed from its id, a little wear). */
export function migrate(raw: unknown, id = ''): EditMap {
  const m = raw as Omit<EditMap, 'v' | 'visualSeed' | 'wear' | 'decals'> & { v: number } & Partial<EditMap>;
  if (m.v === 2) return m as EditMap;
  return { ...m, v: 2, visualSeed: seedOf(id || m.name || 'mapa'), wear: 'pouco', decals: [] } as EditMap;
}
