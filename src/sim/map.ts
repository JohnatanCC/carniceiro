import { rng, Rng } from './rng';

export const W = 64, H = 3.5, CEIL = 3.2, STEP = 0.7;
export const SOLID = 0, FLOOR = 1, VOID = 2;
export const B_NONE = 0, B_LOCKER = 1, B_CONTAINER = 2, B_PROP = 3, B_RUBBLE = 4, B_WINDOW = 5, B_PALLET = 6, B_TALL = 7;
export type Loot = 'key' | 'medkit' | 'lock';
export type ZoneKind = 'room' | 'corridor' | 'yard' | 'stairs';
export interface Door { cx: number; cz: number; ox: number; oz: number }
export interface Zone { id: number; name: string; level: number; kind: ZoneKind; type: string; x0: number; z0: number; x1: number; z1: number; doors: Door[]; free: number[] }
export interface Locker { id: number; level: number; cx: number; cz: number; dx: number; dz: number; locked: boolean; lockUsed: boolean }
export interface Container { id: number; level: number; cx: number; cz: number; kind: 'gaveta' | 'armario'; loot: Loot | null; searched: boolean; zone: number }
export interface Pallet { id: number; level: number; cells: [number, number][]; alongX: boolean; state: 'up' | 'down' | 'broken' }
export interface WindowV { id: number; level: number; cx: number; cz: number; passX: boolean }
export interface Lamp { level: number; x: number; z: number; y: number; color: [number, number, number]; power: number }
export interface Prop { level: number; cx: number; cz: number; kind: string }
/** Stair ramp along X: rise 1 = height 0 at x0 up to H at x1+1; rise -1 = the opposite. closeZ is the z of the under-ramp wall. */
export interface Ramp { x0: number; z0: number; x1: number; z1: number; rise: 1 | -1; closeZ: number }
export interface GameMap {
  cells: Uint8Array[]; block: Uint8Array[]; glass: Uint8Array[]; zoneOf: Int16Array[];
  /** ramp index + 1 per cell, 0 = no ramp */
  ramp: Uint8Array; ramps: Ramp[]; marks: Record<string, { x: number; y: number; z: number }>;
  /** every doorway cell (drawn with a lintel) */
  doorways: { level: number; cx: number; cz: number }[];
  zones: Zone[]; lockers: Locker[]; containers: Container[]; pallets: Pallet[]; windows: WindowV[]; lamps: Lamp[]; props: Prop[];
  spawn: { x: number; z: number; y: number; yaw: number }; monsterSpawn: { x: number; z: number; y: number };
  exit: { x: number; z: number; cx: number; cz: number };
}
export const idx = (cx: number, cz: number) => cx + cz * W;
export const levelOf = (y: number) => (y > H * 0.5 ? 1 : 0);
export function rampHeight(r: Ramp, x: number): number {
  const len = r.x1 + 1 - r.x0;
  const h = r.rise === 1 ? (H * (x - r.x0)) / len : (H * (r.x1 + 1 - x)) / len;
  return Math.max(0, Math.min(H, h));
}
/** True when the cell is open space on that level (floor or stair ramp). */
export function isOpen(map: GameMap, level: number, cx: number, cz: number): boolean {
  if (cx < 0 || cz < 0 || cx >= W || cz >= W) return false;
  const i = idx(cx, cz);
  return map.cells[level][i] === FLOOR || map.ramp[i] !== 0;
}
/** Ground height reachable at (x,z) from height y, or null when blocked. */
export function surface(map: GameMap, x: number, z: number, y: number): number | null {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W || cz >= W) return null;
  const i = idx(cx, cz);
  const r = map.ramp[i];
  if (r) { const h = rampHeight(map.ramps[r - 1], x); return Math.abs(h - y) <= STEP ? h : null; }
  if (map.cells[0][i] === FLOOR && map.block[0][i] === B_NONE && Math.abs(y) <= STEP) return 0;
  if (map.cells[1][i] === FLOOR && map.block[1][i] === B_NONE && Math.abs(y - H) <= STEP) return H;
  return null;
}
export function zoneAt(map: GameMap, x: number, z: number, y: number): number {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W || cz >= W) return -1;
  return map.zoneOf[levelOf(y)][idx(cx, cz)];
}

type RoomSpec = [number, string, number, number, number, number, [number, number][], string];
const ROOMS: RoomSpec[] = [
  [0, 'Sala dos Professores', 1, 9, 7, 21, [[8, 12], [8, 19]], 'office'],
  [0, 'Depósito', 13, 1, 19, 7, [[16, 8]], 'storage'],
  [0, 'Salão', 22, 1, 32, 7, [[24, 8], [30, 8]], 'hall'],
  [0, 'Sala 1', 38, 9, 44, 21, [[37, 11], [37, 19]], 'class'],
  [0, 'Sala 2', 38, 23, 44, 35, [[37, 25]], 'class'],
  [0, 'Recepção', 13, 38, 19, 44, [[16, 37]], 'reception'],
  [0, 'Saguão', 21, 38, 25, 44, [[22, 37], [23, 37], [24, 37]], 'lobby'],
  [0, 'Enfermaria', 27, 38, 32, 44, [[29, 37]], 'infirmary'],
  [1, 'Sala 3', 1, 9, 7, 21, [[8, 15]], 'class'],
  [1, 'Sala 4', 1, 23, 7, 35, [[8, 25], [8, 33]], 'class'],
  [1, 'Laboratório', 13, 1, 21, 7, [[17, 8]], 'lab'],
  [1, 'Biblioteca', 23, 1, 32, 7, [[25, 8], [31, 8]], 'library'],
  [1, 'Sala 5', 38, 9, 44, 21, [[37, 15]], 'class'],
  [1, 'Sala de Música', 13, 38, 19, 44, [[16, 37]], 'music'],
  [1, 'Vestiário', 26, 38, 32, 44, [[29, 37]], 'locker'],
];
// level, cx, cz, dx, dz
const LOCKERS: number[][] = [
  [0, 9, 3, 1, 0], [0, 9, 24, 1, 0], [0, 9, 40, 1, 0], [0, 15, 9, 0, 1], [0, 28, 9, 0, 1],
  [0, 36, 8, -1, 0], [0, 36, 22, -1, 0], [0, 36, 30, -1, 0], [0, 14, 36, 0, -1], [0, 31, 36, 0, -1],
  [0, 1, 10, 1, 0], [0, 27, 1, 0, 1], [0, 44, 35, -1, 0],
  [1, 9, 13, 1, 0], [1, 9, 38, 1, 0], [1, 14, 9, 0, 1], [1, 30, 9, 0, 1],
  [1, 36, 6, -1, 0], [1, 36, 25, -1, 0], [1, 36, 33, -1, 0], [1, 20, 36, 0, -1], [1, 24, 36, 0, -1],
  [1, 26, 44, 0, -1], [1, 27, 44, 0, -1], [1, 28, 44, 0, -1], [1, 30, 44, 0, -1], [1, 31, 44, 0, -1], [1, 32, 44, 0, -1],
  [1, 26, 40, 1, 0], [1, 26, 41, 1, 0], [1, 1, 31, 1, 0], [1, 32, 4, -1, 0],
];
// level, cx, cz, kind(0 gaveta, 1 armario)
const CONTAINERS: number[][] = [
  [0, 1, 14, 0], [0, 7, 16, 1], [0, 1, 21, 0], [0, 5, 9, 1],
  [0, 13, 1, 1], [0, 19, 1, 1], [0, 13, 6, 0],
  [0, 22, 1, 1], [0, 32, 6, 0],
  [0, 44, 10, 0], [0, 44, 20, 1], [0, 41, 10, 0],
  [0, 44, 24, 0], [0, 44, 29, 1], [0, 41, 35, 0],
  [0, 13, 44, 0], [0, 19, 44, 1], [0, 18, 42, 0],
  [0, 21, 44, 0],
  [0, 32, 40, 1], [0, 30, 44, 0], [0, 27, 44, 1],
  [1, 1, 10, 0], [1, 4, 10, 0], [1, 1, 21, 1],
  [1, 1, 24, 0], [1, 4, 24, 0], [1, 1, 35, 1],
  [1, 13, 1, 1], [1, 21, 1, 0], [1, 21, 6, 1],
  [1, 23, 1, 0], [1, 29, 1, 0], [1, 32, 7, 1],
  [1, 44, 10, 0], [1, 41, 10, 0], [1, 44, 21, 1],
  [1, 13, 44, 1], [1, 19, 44, 0], [1, 19, 39, 0],
  [1, 32, 39, 1],
];
const PROPS: [number, number, number, string][] = [
  [0, 3, 12, 'table'], [0, 4, 12, 'table'], [0, 3, 16, 'table'], [0, 4, 16, 'table'], [0, 4, 19, 'table'],
  [0, 15, 2, 'shelf'], [0, 15, 3, 'shelf'], [0, 15, 4, 'shelf'], [0, 17, 2, 'shelf'], [0, 17, 3, 'shelf'], [0, 17, 4, 'shelf'],
  [0, 24, 3, 'table'], [0, 25, 3, 'table'], [0, 28, 4, 'table'], [0, 29, 4, 'table'],
  [0, 15, 40, 'table'], [0, 16, 40, 'table'], [0, 17, 40, 'table'],
  [0, 21, 40, 'bench'], [0, 25, 40, 'bench'],
  [0, 27, 41, 'bed'], [0, 27, 43, 'bed'], [0, 32, 43, 'bed'],
  [1, 14, 3, 'table'], [1, 15, 3, 'table'], [1, 16, 3, 'table'], [1, 18, 3, 'table'], [1, 19, 3, 'table'], [1, 20, 3, 'table'],
  [1, 26, 2, 'shelf'], [1, 26, 3, 'shelf'], [1, 26, 4, 'shelf'], [1, 26, 5, 'shelf'],
  [1, 28, 2, 'shelf'], [1, 28, 3, 'shelf'], [1, 28, 4, 'shelf'], [1, 28, 5, 'shelf'],
  [1, 30, 2, 'shelf'], [1, 30, 3, 'shelf'], [1, 30, 4, 'shelf'], [1, 30, 5, 'shelf'],
  [1, 16, 41, 'piano'], [1, 17, 41, 'piano'],
  [1, 29, 41, 'bench'], [1, 30, 41, 'bench'],
];
// level, x0, z0, x1, z1
const RUBBLE: number[][] = [[0, 34, 14, 36, 16], [0, 9, 26, 11, 28], [1, 9, 28, 11, 30], [1, 20, 9, 22, 11]];
const GLASS: number[][] = [
  [0, 9, 16, 11, 16], [0, 19, 34, 19, 36], [0, 30, 9, 30, 11], [0, 16, 16, 18, 18], [0, 26, 24, 28, 26], [0, 21, 29, 24, 30], [0, 10, 5, 10, 6],
  [1, 34, 28, 36, 28], [1, 9, 22, 11, 22], [1, 14, 34, 14, 36], [1, 27, 9, 27, 11], [1, 35, 39, 35, 40],
];
const WINDOWS: number[][] = [[0, 37, 31], [0, 12, 20], [0, 33, 26], [1, 8, 12], [1, 37, 19], [1, 28, 8]];
// level, fixed coord, alongX(1: cells vary in x at z=fixed.. see below)
// [level, x0, z0, x1, z1]
const PALLETS: number[][] = [
  [0, 19, 9, 19, 11], [0, 28, 34, 28, 36], [0, 9, 31, 11, 31], [0, 34, 27, 36, 27],
  [1, 34, 22, 36, 22], [1, 22, 34, 22, 36], [1, 9, 19, 11, 19], [1, 24, 9, 24, 11],
];
const WARM: [number, number, number] = [1, 0.9, 0.72], COLD: [number, number, number] = [0.72, 0.85, 1];
// level, x, z, power, cold?
const LAMPS: number[][] = [
  [0, 23.5, 41, 1.0, 0], [0, 16, 35.5, 0.8, 0], [0, 30, 35.5, 0.6, 0], [0, 10.5, 20, 0.8, 0], [0, 10.5, 40, 0.5, 0],
  [0, 26, 10.5, 0.8, 0], [0, 35.5, 24, 0.7, 0], [0, 35.5, 6, 0.5, 0], [0, 29.5, 41, 0.7, 1], [0, 41, 15, 0.5, 0],
  [0, 27, 4, 0.6, 0], [0, 4, 5.5, 0.5, 0], [0, 41, 40, 0.5, 0],
  [1, 10.5, 10, 0.7, 0], [1, 10.5, 36, 0.6, 0], [1, 15, 10.5, 0.6, 0], [1, 30, 10.5, 0.7, 0], [1, 35.5, 18, 0.8, 0],
  [1, 35.5, 38, 0.5, 0], [1, 23, 35.5, 0.7, 0], [1, 27, 6.5, 0.5, 0], [1, 29, 41, 0.6, 1], [1, 16, 39.5, 0.4, 0],
  [1, 4, 29, 0.5, 0], [1, 4, 5.5, 0.5, 0], [1, 41, 40, 0.5, 0],
];

export function buildMap(seed: number): GameMap {
  const R = rng(seed);
  const N = W * W;
  const map: GameMap = {
    cells: [new Uint8Array(N), new Uint8Array(N)], block: [new Uint8Array(N), new Uint8Array(N)],
    glass: [new Uint8Array(N), new Uint8Array(N)], zoneOf: [new Int16Array(N).fill(-1), new Int16Array(N).fill(-1)],
    ramp: new Uint8Array(N), zones: [], marks: {}, doorways: [],
    ramps: [{ x0: 1, z0: 1, x1: 7, z1: 2, rise: -1, closeZ: 3 }, { x0: 38, z0: 43, x1: 44, z1: 44, rise: 1, closeZ: 43 }], lockers: [], containers: [], pallets: [], windows: [], lamps: [], props: [],
    spawn: { x: 23.5, z: 42.5, y: 0, yaw: 0 }, monsterSpawn: { x: 30.5, z: 10.5, y: H },
    exit: { x: 23.5, z: 44.5, cx: 23, cz: 45 },
  };
  const addZone = (name: string, level: number, kind: ZoneKind, type: string, x0: number, z0: number, x1: number, z1: number, carve = true): Zone => {
    const z: Zone = { id: map.zones.length, name, level, kind, type, x0, z0, x1, z1, doors: [], free: [] };
    map.zones.push(z);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (carve) map.cells[level][idx(cx, cz)] = FLOOR;
      if (map.zoneOf[level][idx(cx, cz)] < 0) map.zoneOf[level][idx(cx, cz)] = z.id;
    }
    return z;
  };
  for (let level = 0; level < 2; level++) {
    const L = level === 0 ? '' : ' (2º andar)';
    // stairs: landing cells are floor on both levels, ramp cells are handled separately
    addZone('Escada Noroeste' + L, level, 'stairs', 'stairs', 1, 3, 7, 7);
    addZone('Escada Sudeste' + L, level, 'stairs', 'stairs', 38, 38, 44, 42);
    for (const [cx, cz] of [[8, 5], [8, 6], [37, 39], [37, 40]]) { map.cells[level][idx(cx, cz)] = FLOOR; }
    map.zoneOf[level][idx(8, 5)] = map.zoneOf[level][idx(8, 6)] = map.zones.length - 2;
    map.zoneOf[level][idx(37, 39)] = map.zoneOf[level][idx(37, 40)] = map.zones.length - 1;
    for (let cx = 1; cx <= 7; cx++) for (const cz of [1, 2]) { map.ramp[idx(cx, cz)] = 1; map.cells[level][idx(cx, cz)] = VOID; map.zoneOf[level][idx(cx, cz)] = map.zones.length - 2; }
    for (let cx = 38; cx <= 44; cx++) for (const cz of [43, 44]) { map.ramp[idx(cx, cz)] = 2; map.cells[level][idx(cx, cz)] = VOID; map.zoneOf[level][idx(cx, cz)] = map.zones.length - 1; }
    addZone('Corredor Oeste Norte' + L, level, 'corridor', 'corridor', 9, 1, 11, 22);
    addZone('Corredor Oeste Sul' + L, level, 'corridor', 'corridor', 9, 23, 11, 44);
    addZone('Corredor Leste Norte' + L, level, 'corridor', 'corridor', 34, 1, 36, 22);
    addZone('Corredor Leste Sul' + L, level, 'corridor', 'corridor', 34, 23, 36, 44);
    addZone('Corredor Norte' + L, level, 'corridor', 'corridor', 12, 9, 33, 11);
    addZone('Corredor Sul' + L, level, 'corridor', 'corridor', 12, 34, 33, 36);
    if (level === 0) {
      const yard = addZone('Pátio', 0, 'yard', 'yard', 13, 13, 32, 32);
      for (const [cx, cz, ox, oz] of [[22, 12, 22, 11], [23, 12, 23, 11], [22, 33, 22, 34], [23, 33, 23, 34]]) {
        map.cells[0][idx(cx, cz)] = FLOOR; map.zoneOf[0][idx(cx, cz)] = yard.id; yard.doors.push({ cx, cz, ox, oz });
      }
    } else {
      for (let cz = 13; cz <= 32; cz++) for (let cx = 13; cx <= 32; cx++) map.cells[1][idx(cx, cz)] = VOID;
    }
  }
  for (const [level, name, x0, z0, x1, z1, doors, type] of ROOMS) {
    const z = addZone(name, level, 'room', type, x0, z0, x1, z1);
    for (const [cx, cz] of doors) {
      map.cells[level][idx(cx, cz)] = FLOOR; map.zoneOf[level][idx(cx, cz)] = z.id;
      const ox = cx < x0 ? cx - 1 : cx > x1 ? cx + 1 : cx, oz = cz < z0 ? cz - 1 : cz > z1 ? cz + 1 : cz;
      z.doors.push({ cx, cz, ox, oz });
    }
  }
  for (let level = 0; level < 2; level++) for (const [cx, cz] of [[8, 5], [8, 6], [37, 39], [37, 40]]) map.doorways.push({ level, cx, cz });
  for (const z of map.zones) for (const d of z.doors) map.doorways.push({ level: z.level, cx: d.cx, cz: d.cz });
  for (const [level, x0, z0, x1, z1] of RUBBLE) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
    map.block[level][idx(cx, cz)] = B_RUBBLE; map.props.push({ level, cx, cz, kind: 'rubble' });
  }
  for (const [level, x0, z0, x1, z1] of GLASS) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) map.glass[level][idx(cx, cz)] = 1;
  WINDOWS.forEach(([level, cx, cz], id) => {
    map.cells[level][idx(cx, cz)] = FLOOR; map.block[level][idx(cx, cz)] = B_WINDOW;
    const passX = isOpen(map, level, cx - 1, cz) && isOpen(map, level, cx + 1, cz);
    map.windows.push({ id, level, cx, cz, passX });
  });
  PALLETS.forEach(([level, x0, z0, x1, z1], id) => {
    const cells: [number, number][] = [];
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) cells.push([cx, cz]);
    map.pallets.push({ id, level, cells, alongX: z0 === z1, state: 'up' });
  });
  LOCKERS.forEach(([level, cx, cz, dx, dz], id) => {
    map.block[level][idx(cx, cz)] = B_LOCKER; map.lockers.push({ id, level, cx, cz, dx, dz, locked: false, lockUsed: false });
  });
  CONTAINERS.forEach(([level, cx, cz, k], id) => {
    map.block[level][idx(cx, cz)] = B_CONTAINER;
    map.containers.push({ id, level, cx, cz, kind: k ? 'armario' : 'gaveta', loot: null, searched: false, zone: map.zoneOf[level][idx(cx, cz)] });
  });
  for (const [level, cx, cz, kind] of PROPS) { map.block[level][idx(cx, cz)] = kind === 'shelf' ? B_TALL : B_PROP; map.props.push({ level, cx, cz, kind }); }
  // student desks in classrooms
  for (const z of map.zones) if (z.type === 'class') {
    for (let cz = z.z0 + 3; cz <= z.z1 - 1; cz += 2) for (const cx of [z.x0 + 1, z.x0 + 3, z.x0 + 5]) {
      const i = idx(cx, cz);
      if (map.block[z.level][i] === B_NONE && R.next() > 0.12) { map.block[z.level][i] = B_PROP; map.props.push({ level: z.level, cx, cz, kind: 'desk' }); }
    }
  }
  for (const [level, x, z, power, cold] of LAMPS) map.lamps.push({ level, x, z, y: level * H + CEIL - 0.15, color: cold ? COLD : WARM, power });
  map.lamps.push({ level: 0, x: 20, z: 24, y: 4.2, color: COLD, power: 1.3 });
  for (const z of map.zones) for (let cz = z.z0; cz <= z.z1; cz++) for (let cx = z.x0; cx <= z.x1; cx++) {
    const i = idx(cx, cz);
    if (map.cells[z.level][i] === FLOOR && map.block[z.level][i] === B_NONE && map.zoneOf[z.level][i] === z.id) z.free.push(i);
  }
  assignLoot(map, R, [0, 32, 40]);
  return map;
}

/** 3 keys in 3 different rooms (at least one per floor, never lobby/reception), a medkit at medkitAt plus 2 more, 12 locks. */
export function assignLoot(map: GameMap, R: Rng, medkitAt: [level: number, cx: number, cz: number]): void {
  const byZone = new Map<number, Container[]>();
  for (const c of map.containers) { if (!byZone.has(c.zone)) byZone.set(c.zone, []); byZone.get(c.zone)!.push(c); }
  const roomsOn = (level: number) => R.shuffle([...byZone.keys()].filter((id) => id >= 0 && map.zones[id].level === level && map.zones[id].kind === "room" && !["lobby", "reception"].includes(map.zones[id].type)));
  const r0 = roomsOn(0), r1 = roomsOn(1);
  const keyRooms = R.next() < 0.5 ? [r0[0], r1[0], r1[1]] : [r0[0], r0[1], r1[0]];
  const [ml, mx, mz] = medkitAt;
  const med = map.containers.find((c) => c.level === ml && c.cx === mx && c.cz === mz);
  if (!med) throw new Error(`mapa: não há gaveta/armário em ${ml},${mx},${mz} para o kit médico`);
  med.loot = "medkit";
  for (const zid of keyRooms) R.pick(byZone.get(zid)!.filter((c) => !c.loot)).loot = "key";
  const rest = R.shuffle(map.containers.filter((c) => !c.loot));
  rest.slice(0, 2).forEach((c) => (c.loot = "medkit"));
  rest.slice(2, 14).forEach((c) => (c.loot = "lock"));
}
