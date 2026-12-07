import { rng, Rng } from './rng';
import type { MapVisual } from './visual';
import { parseLayout, sizeLayout, type LayoutDef, type SchoolSize } from './layout';
import { ESCOLA } from './layoutData';

export const W = 64, H = 3.5, CEIL = 3.2, STEP = 0.7;
export const SOLID = 0, FLOOR = 1, VOID = 2;
export const B_NONE = 0, B_LOCKER = 1, B_CONTAINER = 2, B_PROP = 3, B_RUBBLE = 4, B_WINDOW = 5, B_PALLET = 6, B_TALL = 7, /** a fence of the Zelador's wire: nobody walks through, sight and shots pass */ B_WIRE = 8;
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
export interface StraightRamp { kind?: 'straight'; x0: number; z0: number; x1: number; z1: number; rise: 1 | -1; closeZ: number }
/**
 * Spiral stair (the CT tower): only the '^' cells of its box (x0..x1, z0..z1) are stair. The height follows the angle
 * round the centre (cx, cz in metres): 0 at angle a0 (rad, 0 = +x, growing toward +z) up to H after |turn| rad,
 * turning the way turn's sign says. Less than a full turn, so the top never sits over the bottom.
 */
export interface SpiralRamp { kind: 'spiral'; x0: number; z0: number; x1: number; z1: number; cx: number; cz: number; a0: number; turn: number }
export type Ramp = StraightRamp | SpiralRamp;
export const isSpiral = (r: Ramp): r is SpiralRamp => r.kind === 'spiral';
export interface GameMap {
  cells: Uint8Array[]; block: Uint8Array[]; glass: Uint8Array[]; zoneOf: Int16Array[];
  /** per-cell finish char code (0 = default), see finishes.ts */
  paint: Uint8Array[];
  /** the look: visual seed, automatic wear, hand-placed decals (visual.ts) */
  visual: MapVisual;
  /** ramp index + 1 per cell, 0 = no ramp */
  ramp: Uint8Array; ramps: Ramp[]; marks: Record<string, { x: number; y: number; z: number }>;
  /** every doorway cell (drawn with a lintel) */
  doorways: { level: number; cx: number; cz: number }[];
  zones: Zone[]; lockers: Locker[]; containers: Container[]; pallets: Pallet[]; windows: WindowV[]; lamps: Lamp[]; props: Prop[];
  spawn: { x: number; z: number; y: number; yaw: number }; monsterSpawn: { x: number; z: number; y: number };
  exit: { x: number; z: number; cx: number; cz: number };
  /** the second way out, only in multiplayer matches (see MapOpts.secondExit) */
  exit2?: { x: number; z: number; cx: number; cz: number };
}
export const idx = (cx: number, cz: number) => cx + cz * W;
export const levelOf = (y: number) => (y > H * 0.5 ? 1 : 0);
export function rampHeight(r: Ramp, x: number, z = 0): number {
  if (isSpiral(r)) {
    const T = Math.abs(r.turn), TAU = Math.PI * 2;
    let a = (Math.atan2(z - r.cz, x - r.cx) - r.a0) * Math.sign(r.turn);
    a = ((a % TAU) + TAU) % TAU;
    // past the top, before the bottom: the nearer end
    if (a > T) a = a - T < TAU - a ? T : 0;
    return (H * a) / T;
  }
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
  if (r) { const h = rampHeight(map.ramps[r - 1], x, z); return Math.abs(h - y) <= STEP ? h : null; }
  if (map.cells[0][i] === FLOOR && map.block[0][i] === B_NONE && Math.abs(y) <= STEP) return 0;
  if (map.cells[1][i] === FLOOR && map.block[1][i] === B_NONE && Math.abs(y - H) <= STEP) return H;
  return null;
}
export function zoneAt(map: GameMap, x: number, z: number, y: number): number {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W || cz >= W) return -1;
  return map.zoneOf[levelOf(y)][idx(cx, cz)];
}

/** What a multiplayer match changes in the map: how many keys, no locks, a second exit. Without them the map is the single-player one. */
export interface MapOpts { keys?: number; locks?: boolean; secondExit?: boolean; size?: SchoolSize }
/** A map from its drawn layout (the school by default, or one made in the editor) plus per-seed loot. */
export function buildMap(seed: number, def: LayoutDef = ESCOLA, opts: MapOpts = {}): GameMap {
  const map = parseLayout(opts.size ? sizeLayout(def, opts.size) : def);
  if (opts.keys !== undefined || opts.locks === false) assignMatchLoot(map, rng(seed), opts.keys ?? 3, opts.locks !== false, def.infirmaryMedkit);
  // a school (a drawer at the fixed infirmary medkit, two rooms with drawers on each floor): keys spread over the floors
  else if (def.infirmaryMedkit && schoolLoot(map, def.infirmaryMedkit)) assignLoot(map, rng(seed), def.infirmaryMedkit);
  else assignLootAnywhere(map, rng(seed), def.infirmaryMedkit);
  if (opts.secondExit && def.exit2) map.exit2 = { ...def.exit2 };
  return map;
}
/**
 * Loot for a multiplayer match: exactly `n` keys, in different rooms while there are rooms (both floors taking
 * turns, never lobby/reception), then in any container left; 3 medkits (one at medkitAt when given); 12 locks if `locks`.
 */
export function assignMatchLoot(map: GameMap, R: Rng, n: number, locks: boolean, medkitAt?: [level: number, cx: number, cz: number]): void {
  if (map.containers.length < n + 3) throw new Error(`mapa: são precisas ao menos ${n + 3} gavetas ou armários de busca (há ${map.containers.length})`);
  const med = medkitAt ? map.containers.find((c) => c.level === medkitAt[0] && c.cx === medkitAt[1] && c.cz === medkitAt[2]) : undefined;
  if (med) med.loot = 'medkit';
  const byZone = new Map<number, Container[]>();
  for (const c of map.containers) { if (!byZone.has(c.zone)) byZone.set(c.zone, []); byZone.get(c.zone)!.push(c); }
  const roomsOn = (level: number) => R.shuffle([...byZone.keys()].filter((id) => id >= 0 && map.zones[id].level === level && map.zones[id].kind === 'room' && !['lobby', 'reception'].includes(map.zones[id].type)));
  const floors = R.next() < 0.5 ? [roomsOn(0), roomsOn(1)] : [roomsOn(1), roomsOn(0)], rooms: number[] = [];
  for (let k = 0; rooms.length < floors[0].length + floors[1].length; k++) for (const f of floors) if (k < f.length) rooms.push(f[k]);
  let keys = 0;
  for (const zid of rooms) {
    if (keys >= n) break;
    const free = byZone.get(zid)!.filter((c) => !c.loot);
    if (free.length) { R.pick(free).loot = 'key'; keys++; }
  }
  const rest = R.shuffle(map.containers.filter((c) => !c.loot));
  while (keys < n) { rest.shift()!.loot = 'key'; keys++; }
  rest.slice(0, med ? 2 : 3).forEach((c) => (c.loot = 'medkit'));
  if (locks) rest.slice(med ? 2 : 3, (med ? 2 : 3) + 12).forEach((c) => (c.loot = 'lock'));
}
/** Loot for maps made in the editor: 3 keys in different zones when it can, 3 medkits, up to 12 locks. */
export function assignLootAnywhere(map: GameMap, R: Rng, medkitAt?: [level: number, cx: number, cz: number]): void {
  if (map.containers.length < 3) throw new Error(`mapa: são precisas ao menos 3 gavetas ou armários de busca para as 3 chaves (há ${map.containers.length})`);
  const order = R.shuffle([...map.containers]), keys: Container[] = [], zones = new Set<number>();
  for (const c of order) if (keys.length < 3 && !zones.has(c.zone)) { keys.push(c); zones.add(c.zone); }
  for (const c of order) if (keys.length < 3 && !keys.includes(c)) keys.push(c);
  keys.forEach((c) => (c.loot = 'key'));
  const med = medkitAt ? map.containers.find((c) => c.level === medkitAt[0] && c.cx === medkitAt[1] && c.cz === medkitAt[2] && !c.loot) : undefined;
  if (med) med.loot = 'medkit';
  const rest = order.filter((c) => !c.loot), meds = med ? 2 : 3;
  rest.slice(0, meds).forEach((c) => (c.loot = 'medkit'));
  rest.slice(meds, meds + 12).forEach((c) => (c.loot = 'lock'));
}
/** What assignLoot needs: a container at medkitAt, and on each floor two key rooms with a container besides that one. */
function schoolLoot(map: GameMap, [ml, mx, mz]: [number, number, number]): boolean {
  if (!map.containers.some((c) => c.level === ml && c.cx === mx && c.cz === mz)) return false;
  const rooms = (level: number) => new Set(map.containers.filter((c) => c.level === level && c.zone >= 0 && !(c.level === ml && c.cx === mx && c.cz === mz)
    && map.zones[c.zone].kind === 'room' && !['lobby', 'reception'].includes(map.zones[c.zone].type)).map((c) => c.zone)).size;
  return rooms(0) >= 2 && rooms(1) >= 2;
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
