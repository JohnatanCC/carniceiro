import * as THREE from 'three';
import { GameMap, Prop, H, CEIL, B_NONE, idx, isOpen } from '../sim/map';
import { rng, type Rng } from '../sim/rng';
import type { GeoBuilder } from './builder';

/** School furniture, drawn once into the baked world: desks with chairs, teacher's desks, big tables, shelves, beds, piano, benches, pillars. */

type Mat = 'wood' | 'metal' | 'concrete' | 'cloth' | 'dark' | 'cabinet' | 'glass';
interface Piece { mat: Mat; cyl: boolean; size: [number, number, number]; m: THREE.Matrix4 }
interface Item { cells: [number, number][]; level: number; pieces: Piece[]; kind?: string }
export interface Cluster { kind: string; level: number; cells: [number, number][]; x0: number; z0: number; x1: number; z1: number }

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Groups of 4-neighbour cells with the same kind on the same floor. */
export function clusters(map: GameMap, kinds: string[]): Cluster[] {
  const key = (l: number, x: number, z: number) => `${l}:${x}:${z}`;
  const at = new Map<string, Prop>();
  for (const p of map.props) if (kinds.includes(p.kind)) at.set(key(p.level, p.cx, p.cz), p);
  const seen = new Set<string>(), out: Cluster[] = [];
  for (const p of map.props) {
    if (!kinds.includes(p.kind) || seen.has(key(p.level, p.cx, p.cz))) continue;
    const cells: [number, number][] = [], stack = [p]; seen.add(key(p.level, p.cx, p.cz));
    while (stack.length) {
      const q = stack.pop()!; cells.push([q.cx, q.cz]);
      for (const [dx, dz] of DIRS) {
        const k = key(q.level, q.cx + dx, q.cz + dz), n = at.get(k);
        if (n && n.kind === p.kind && !seen.has(k)) { seen.add(k); stack.push(n); }
      }
    }
    const xs = cells.map((c) => c[0]), zs = cells.map((c) => c[1]);
    out.push({ kind: p.kind, level: p.level, cells, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) });
  }
  return out;
}

const zoneOfCell = (map: GameMap, l: number, x: number, z: number) => map.zoneOf[l][idx(x, z)];
const axisDir = (dx: number, dz: number): [number, number] => (Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1]);
/** Open cells straight ahead of a block, up to a wall. */
function roomAhead(map: GameMap, c: Cluster, [dx, dz]: [number, number]): number {
  let best = Infinity;
  for (const [x, z] of c.cells) {
    if (c.cells.some(([ox, oz]) => ox === x + dx && oz === z + dz)) continue;
    let n = 0; while (n < 30 && isOpen(map, c.level, x + dx * (n + 1), z + dz * (n + 1))) n++;
    best = Math.min(best, n);
  }
  return best === Infinity ? 0 : best;
}

/** Where a room's desks look: all the same way, toward the room's tables; with none, toward the end with more free floor. */
export function deskFacing(map: GameMap, p: Prop): [number, number] {
  const zone = zoneOfCell(map, p.level, p.cx, p.cz);
  const inRoom = (q: Prop) => q.level === p.level && zone >= 0 && zoneOfCell(map, q.level, q.cx, q.cz) === zone;
  const desks = map.props.filter((q) => q.kind === 'desk' && inRoom(q)), tables = map.props.filter((q) => q.kind === 'table' && inRoom(q));
  const mean = (ps: Prop[]) => [ps.reduce((s, q) => s + q.cx, 0) / ps.length, ps.reduce((s, q) => s + q.cz, 0) / ps.length];
  const [dx0, dz0] = desks.length ? mean(desks) : [p.cx, p.cz];
  if (tables.length) { const [tx, tz] = mean(tables); return axisDir(tx - dx0, tz - dz0); }
  const z = map.zones[zone];
  if (!z) return [0, 1];
  const xs = desks.map((q) => q.cx), zs = desks.map((q) => q.cz);
  if (z.x1 - z.x0 >= z.z1 - z.z0) return [Math.min(...xs) - z.x0 >= z.x1 - Math.max(...xs) ? -1 : 1, 0];
  return [0, Math.min(...zs) - z.z0 >= z.z1 - Math.max(...zs) ? -1 : 1];
}

/** Which way a teacher's desk faces (toward its students; with none, toward the roomier side). */
export function tableFront(map: GameMap, c: Cluster): [number, number] {
  const alongX = c.x1 - c.x0 >= c.z1 - c.z0, zone = zoneOfCell(map, c.level, c.x0, c.z0);
  const desks = map.props.filter((q) => q.kind === 'desk' && q.level === c.level && zone >= 0 && zoneOfCell(map, q.level, q.cx, q.cz) === zone);
  if (desks.length) {
    const m = (alongX ? desks.reduce((s, q) => s + q.cz, 0) - (c.z0 + c.z1) / 2 * desks.length : desks.reduce((s, q) => s + q.cx, 0) - (c.x0 + c.x1) / 2 * desks.length);
    return alongX ? [0, m >= 0 ? 1 : -1] : [m >= 0 ? 1 : -1, 0];
  }
  const sides: [number, number][] = alongX ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
  return roomAhead(map, c, sides[0]) >= roomAhead(map, c, sides[1]) ? sides[0] : sides[1];
}

/** Which way a shelf unit of a block faces: a single row turns its back to a wall (or faces the roomier side); in a deeper block the first row faces out one way and the rest the other. */
export function shelfFacing(map: GameMap, c: Cluster, x: number, z: number): [number, number] {
  const alongX = c.x1 - c.x0 >= c.z1 - c.z0, rows = alongX ? c.z1 - c.z0 + 1 : c.x1 - c.x0 + 1, r = alongX ? z - c.z0 : x - c.x0;
  const plus: [number, number] = alongX ? [0, 1] : [1, 0], minus: [number, number] = alongX ? [0, -1] : [-1, 0];
  if (rows > 1) return r === 0 ? minus : plus;
  const ap = roomAhead(map, c, plus), am = roomAhead(map, c, minus);
  return ap >= am ? plus : minus;
}

/** Builds pieces in a local frame (origin on the floor, +z = front) and places them. */
class Frame {
  readonly pieces: Piece[] = [];
  private base: THREE.Matrix4;
  constructor(x: number, y: number, z: number, yaw: number) { this.base = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); }
  box(mat: Mat, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot?: THREE.Matrix4) { this.put(mat, false, [sx, sy, sz], x, y, z, rot); }
  leg(mat: Mat, x: number, y0: number, z: number, h: number, r = 0.016, rot?: THREE.Matrix4) { this.put(mat, true, [r, h, r], x, y0 + h / 2, z, rot); }
  private put(mat: Mat, cyl: boolean, size: [number, number, number], x: number, y: number, z: number, rot?: THREE.Matrix4) {
    const local = new THREE.Matrix4().makeTranslation(x, y, z);
    const m = rot ? this.base.clone().multiply(rot).multiply(local) : this.base.clone().multiply(local);
    this.pieces.push({ mat, cyl, size, m });
  }
}
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);

function desk(map: GameMap, p: Prop, R: Rng): Item {
  const [dx, dz] = deskFacing(map, p), messy = R.next() < 0.1;
  const f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, yawOf(dx, dz));
  // desk: wooden top on tube legs, book tray under it; a messy one is knocked askew (up to 0.3 rad)
  const turn = messy ? R.range(-0.3, 0.3) : R.range(-0.04, 0.04);
  const tr = new THREE.Matrix4().makeTranslation(0, 0, 0.12).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.12));
  f.box('wood', 0, 0.72, 0.12, 0.6, 0.03, 0.42, tr);
  f.box('dark', 0, 0.58, 0.12, 0.54, 0.02, 0.34, tr);
  for (const sx of [-0.27, 0.27]) for (const sz of [-0.06, 0.3]) f.leg('metal', sx, 0, sz, 0.705, 0.016, tr);
  // chair on the other side, facing the desk
  const chair = (rot?: THREE.Matrix4) => {
    f.box('wood', 0, 0.44, -0.28, 0.38, 0.03, 0.34, rot);
    f.box('wood', 0, 0.72, -0.44, 0.36, 0.22, 0.025, rot);
    for (const sx of [-0.16, 0.16]) for (const sz of [-0.43, -0.13]) f.leg('metal', sx, 0, sz, sz < -0.3 ? 0.84 : 0.43, 0.012, rot);
  };
  if (messy) chair(new THREE.Matrix4().makeTranslation(0.42, 0.2, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2))); // tipped over on its side
  else chair();
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces };
}

function tableCluster(map: GameMap, c: Cluster, R: Rng): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, y = c.level * H;
  if (Math.min(w, d) === 1) { // teacher's desk: long top with a drawer pedestal at one end
    const len = Math.max(w, d) - 0.1, [fx, fz] = tableFront(map, c);
    const f = new Frame(c.x0 + w / 2, y, c.z0 + d / 2, yawOf(fx, fz)); // local +z toward the students
    f.box('wood', 0, 0.76, 0, len, 0.045, 0.8);
    f.box('wood', 0, 0.45, 0.36, len - 0.1, 0.5, 0.025); // modesty panel, on the students' side
    const end = len / 2 - 0.24, side = R.next() < 0.5 ? 1 : -1;
    f.box('dark', side * end, 0.37, 0, 0.42, 0.74, 0.7);
    for (const k of [0.15, 0.37, 0.59]) f.box('metal', side * end, k, -0.355, 0.12, 0.02, 0.02); // drawer pulls, teacher's side
    for (const sz of [-0.34, 0.34]) f.leg('metal', -side * (len / 2 - 0.06), 0, sz, 0.74, 0.02);
    return { cells: c.cells, level: c.level, pieces: f.pieces };
  }
  // big table: one top over the whole block, legs at the corners and every 2 m
  const f = new Frame(c.x0 + w / 2, y, c.z0 + d / 2, 0), tw = w - 0.1, td = d - 0.1;
  f.box('wood', 0, 0.78, 0, tw, 0.06, td);
  f.box('dark', 0, 0.71, 0, tw - 0.1, 0.08, td - 0.1);
  const xs: number[] = [], zs: number[] = [];
  for (let a = -tw / 2 + 0.08; a < tw / 2 - 0.08 + 1e-6; a += Math.max(0.5, (tw - 0.16) / Math.max(1, Math.ceil((tw - 0.16) / 2)))) xs.push(a);
  for (let a = -td / 2 + 0.08; a < td / 2 - 0.08 + 1e-6; a += Math.max(0.5, (td - 0.16) / Math.max(1, Math.ceil((td - 0.16) / 2)))) zs.push(a);
  for (const x of xs) for (const z of zs) if (x === xs[0] || x === xs[xs.length - 1] || z === zs[0] || z === zs[zs.length - 1]) f.leg('metal', x, 0, z, 0.68, 0.025);
  return { cells: c.cells, level: c.level, pieces: f.pieces };
}

function shelf(map: GameMap, c: Cluster, p: Prop, R: Rng): Item {
  const [dx, dz] = shelfFacing(map, c, p.cx, p.cz), f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, yawOf(dx, dz));
  const back = -0.28;
  f.box('wood', 0, 1.0, back - 0.17, 0.94, 2.0, 0.02);
  for (const sx of [-0.46, 0.46]) f.box('wood', sx, 1.0, back, 0.03, 2.0, 0.36);
  const levels = [0.08, 0.58, 1.08, 1.58];
  for (const ly of [...levels, 1.98]) f.box('wood', 0, ly, back, 0.9, 0.03, 0.34);
  for (const ly of levels) {
    let x = -0.43;
    while (x < 0.4) {
      const bw = R.range(0.03, 0.08), bh = R.range(0.16, 0.32), gap = R.next() < 0.12;
      if (!gap && x + bw < 0.43) f.box(R.next() < 0.25 ? 'cloth' : R.next() < 0.5 ? 'dark' : 'wood', x + bw / 2, ly + 0.015 + bh / 2, back + R.range(-0.02, 0.02), bw, bh, R.range(0.2, 0.26));
      x += bw + (gap ? 0.08 : 0.004);
    }
  }
  const fallen = 1 + (R.next() < 0.5 ? 1 : 0); // books on the floor in front
  for (let k = 0; k < fallen; k++) { // spun around its own centre
    const mat: Mat = R.next() < 0.5 ? 'cloth' : 'dark', at = new THREE.Matrix4().makeTranslation(R.range(-0.28, 0.28), 0.02, R.range(0.05, 0.3));
    f.box(mat, 0, 0, 0, 0.17, 0.04, 0.24, at.multiply(new THREE.Matrix4().makeRotationY(R.range(0, 3))));
  }
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces };
}

/** Hospital bed over its block (2 cells = 2 m): head against the wall end, or the lower end if none. */
function bed(map: GameMap, c: Cluster): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, alongX = w > d, len = Math.max(w, d);
  const headMinus = !isOpen(map, c.level, alongX ? c.x0 - 1 : c.x0, alongX ? c.z0 : c.z0 - 1) || isOpen(map, c.level, alongX ? c.x1 + 1 : c.x1, alongX ? c.z1 : c.z1 + 1);
  const foot: [number, number] = alongX ? [headMinus ? 1 : -1, 0] : [0, headMinus ? 1 : -1];
  const f = new Frame(c.x0 + w / 2, c.level * H, c.z0 + d / 2, yawOf(foot[0], foot[1])), L = len - 0.1, h = -L / 2 + 0.03;
  for (const sx of [-0.43, 0.43]) for (const sz of [h, L / 2 - 0.03]) f.leg('metal', sx, 0, sz, sz < 0 ? 0.85 : 0.5, 0.018);
  for (const sx of [-0.43, 0.43]) f.box('metal', sx, 0.3, 0, 0.03, 0.04, L - 0.06);
  for (const y of [0.55, 0.7, 0.82]) f.box('metal', 0, y, h, 0.86, 0.025, 0.025); // head rail
  f.box('metal', 0, 0.48, L / 2 - 0.03, 0.86, 0.025, 0.025); // foot rail
  f.box('cloth', 0, 0.4, 0.02, 0.82, 0.16, L - 0.14);
  f.box('cloth', 0, 0.52, h + 0.25, 0.5, 0.08, 0.3);
  if (len > 1) f.box('cloth', 0, 0.49, 0.25, 0.84, 0.03, L * 0.55); // folded blanket
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'bed' };
}

/** Upright piano over its whole block (a 2-cell block is one wider piano), back to a wall or facing the roomier side. */
function piano(map: GameMap, c: Cluster): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, alongX = w >= d, len = Math.max(w, d), y = c.level * H;
  const sides: [number, number][] = alongX ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
  const room = ([dx, dz]: [number, number]) => { // open cells in front of the block, wall first
    let n = 0, x = dx > 0 ? c.x1 : c.x0, z = dz > 0 ? c.z1 : c.z0;
    while (n < 20 && isOpen(map, c.level, x + dx * (n + 1), z + dz * (n + 1))) n++;
    return n;
  };
  const [dx, dz] = room(sides[0]) >= room(sides[1]) ? sides[0] : sides[1];
  const f = new Frame(c.x0 + w / 2, y, c.z0 + d / 2, yawOf(dx, dz)), W = Math.min(1.55, len - 0.1), K = W - 0.12;
  f.box('dark', 0, 0.62, -0.25, W, 1.24, 0.46);
  f.box('dark', 0, 0.68, 0.06, W, 0.06, 0.18);
  f.box('cloth', 0, 0.725, 0.08, K, 0.025, 0.13); // white keys
  const keys = Math.floor(K / 0.0235);
  for (let k = 0; k < keys; k++) if (![2, 6].includes(k % 7)) f.box('dark', -K / 2 + 0.02 + k * 0.0235, 0.745, 0.05, 0.012, 0.02, 0.07); // black keys
  for (const sx of [-W / 2 + 0.04, W / 2 - 0.04]) f.box('dark', sx, 0.32, 0.08, 0.06, 0.64, 0.06);
  f.box('dark', 0, 0.45, 0.36, 0.5, 0.04, 0.24); // stool
  for (const sx of [-0.22, 0.22]) for (const sz of [0.27, 0.45]) f.leg('dark', sx, 0, sz, 0.43, 0.018);
  return { cells: c.cells, level: c.level, pieces: f.pieces };
}

function benchCluster(c: Cluster): Item[] {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, alongX = w >= d, out: Item[] = [];
  const rows = alongX ? d : w, len = alongX ? w : d;
  for (let r = 0; r < rows; r++) {
    const cells = c.cells.filter(([x, z]) => (alongX ? z : x) === (alongX ? c.z0 : c.x0) + r);
    if (!cells.length) continue;
    const cx = alongX ? c.x0 + len / 2 : c.x0 + r + 0.5, cz = alongX ? c.z0 + r + 0.5 : c.z0 + len / 2;
    const f = new Frame(cx, c.level * H, cz, alongX ? 0 : Math.PI / 2), L = len - 0.1;
    f.box('wood', 0, 0.43, 0, L, 0.06, 0.4);
    f.box('wood', 0, 0.38, 0, L - 0.1, 0.04, 0.06);
    for (let k = 0; k < len; k++) for (const sz of [-0.15, 0.15]) f.box('dark', -len / 2 + k + 0.5, 0.2, sz, 0.05, 0.4, 0.05);
    out.push({ cells: alongX ? cells : cells, level: c.level, pieces: f.pieces });
  }
  // a bench row covers its own cells; if the block was not a full rectangle the per-row filter above keeps it inside
  return out;
}

function pillarCluster(c: Cluster): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, f = new Frame(c.x0 + w / 2, c.level * H, c.z0 + d / 2, 0);
  f.box('concrete', 0, CEIL / 2, 0, w - 0.1, CEIL, d - 0.1);
  f.box('dark', 0, 0.08, 0, w - 0.02, 0.16, d - 0.02);
  f.box('concrete', 0, CEIL - 0.08, 0, w - 0.02, 0.16, d - 0.02); // capital
  return { cells: c.cells, level: c.level, pieces: f.pieces };
}

/** Raised concrete planter, dry soil and a dead tree whose branches stay over the planter. */
function planter(c: Cluster, R: Rng): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, f = new Frame(c.x0 + w / 2, c.level * H, c.z0 + d / 2, 0);
  const t = 0.12, hw = w / 2 - 0.04, hd = d / 2 - 0.04;
  for (const s of [-1, 1]) { f.box('concrete', s * (hw - t / 2), 0.22, 0, t, 0.44, hd * 2); f.box('concrete', 0, 0.22, s * (hd - t / 2), hw * 2 - 2 * t, 0.44, t); }
  f.box('dark', 0, 0.36, 0, hw * 2 - 2 * t, 0.06, hd * 2 - 2 * t);
  const big = Math.min(w, d) > 1, h = big ? 4.4 : 3.0, reach = Math.min(hw, hd) - 0.08;
  f.box('dark', 0, 0.39 + h / 2, 0, big ? 0.26 : 0.16, h, big ? 0.26 : 0.16, new THREE.Matrix4().makeRotationY(R.range(0, 3)));
  for (let k = 0; k < (big ? 7 : 4); k++) {
    // a branch from the trunk, tilted up and out; its length keeps the tip over the planter
    const yaw = R.range(0, Math.PI * 2), tilt = R.range(0.5, 1.1), len = reach / Math.sin(tilt), y = 0.39 + h * R.range(0.45, 0.92);
    const rot = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(tilt));
    f.box('dark', 0, 0, 0, 0.06, len, 0.06, new THREE.Matrix4().makeTranslation(0, y, 0).multiply(rot).multiply(new THREE.Matrix4().makeTranslation(0, len / 2, 0)));
  }
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'planter' };
}
/** Concrete footing of a yard lamp post (the pole and lamp are drawn with the lights). */
function post(p: Prop): Item {
  const f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, 0);
  f.box('concrete', 0, 0.2, 0, 0.42, 0.4, 0.42); f.box('metal', 0, 0.46, 0, 0.2, 0.12, 0.2);
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'post' };
}
/** Side of the cell that has a wall (back of a fountain), else +z. */
function wallSide(map: GameMap, p: Prop): [number, number] {
  return DIRS.find(([dx, dz]) => !isOpen(map, p.level, p.cx + dx, p.cz + dz)) ?? [0, 1];
}
function bin(map: GameMap, p: Prop, R: Rng): Item {
  const [dx, dz] = wallSide(map, p), f = new Frame(p.cx + 0.5 + dx * 0.15, p.level * H, p.cz + 0.5 + dz * 0.15, R.range(0, 3));
  f.leg('metal', 0, 0, 0, 0.78, 0.24); f.leg('dark', 0, 0.78, 0, 0.04, 0.26);
  if (R.next() < 0.6) f.box('cloth', R.range(-0.25, 0.1), 0.02, 0.32, 0.18, 0.03, 0.14); // litter on the floor
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'bin' };
}
/** Drinking fountain: steel basin on a pedestal, back to the wall. */
function fountain(map: GameMap, p: Prop): Item {
  const [dx, dz] = wallSide(map, p), f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, yawOf(-dx, -dz));
  f.box('concrete', 0, 0.4, -0.3, 0.5, 0.8, 0.36);
  f.box('metal', 0, 0.86, -0.22, 0.6, 0.12, 0.5); f.box('dark', 0, 0.92, -0.2, 0.46, 0.02, 0.36);
  f.leg('metal', 0.12, 0.92, -0.38, 0.1, 0.02);
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'fountain' };
}

/** Along-wall block (sofa, counter, cabinets, showcase): centre, length, and the yaw that puts its back to the wall. */
function againstWall(map: GameMap, c: Cluster): { x: number; z: number; len: number; yaw: number } {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, alongX = w >= d;
  const sides: [number, number][] = alongX ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
  const blocked = ([dx, dz]: [number, number]) => c.cells.filter(([x, z]) => !isOpen(map, c.level, x + dx, z + dz) || map.block[c.level][idx(x + dx, z + dz)] !== B_NONE).length;
  const back = blocked(sides[0]) >= blocked(sides[1]) ? sides[0] : sides[1];
  return { x: c.x0 + w / 2, z: c.z0 + d / 2, len: Math.max(w, d), yaw: yawOf(-back[0], -back[1]) };
}
/** Low steel filing cabinets, one per cell. */
function cabinets(map: GameMap, c: Cluster, R: Rng): Item {
  const a = againstWall(map, c), f = new Frame(a.x, c.level * H, a.z, a.yaw);
  for (let k = 0; k < a.len; k++) {
    const x = -a.len / 2 + k + 0.5, h = R.next() < 0.5 ? 1.3 : 1.0;
    f.box('cabinet', x, h / 2, -0.18, 0.9, h, 0.6);
    for (let d = 0; d < (h > 1.1 ? 4 : 3); d++) { f.box('dark', x, 0.18 + d * 0.31, 0.125, 0.84, 0.01, 0.01); f.box('metal', x, 0.3 + d * 0.31, 0.13, 0.14, 0.025, 0.02); }
    if (R.next() < 0.4) f.box('cabinet', x, 0.3 + R.int(2) * 0.31, 0.16, 0.8, 0.26, 0.1); // a drawer left open
  }
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'cabinet' };
}
/** Dead pot plant. */
function plant(p: Prop, R: Rng): Item {
  const f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, R.range(0, 3));
  f.leg('concrete', 0, 0, 0, 0.42, 0.2); f.leg('dark', 0, 0.4, 0, 0.03, 0.18);
  for (let k = 0; k < 5; k++) {
    const len = R.range(0.5, 1.0), rot = new THREE.Matrix4().makeRotationY(R.range(0, 6.3)).multiply(new THREE.Matrix4().makeRotationX(R.range(0.1, 0.4)));
    f.box('dark', 0, 0, 0, 0.025, len, 0.025, new THREE.Matrix4().makeTranslation(0, 0.43, 0).multiply(rot).multiply(new THREE.Matrix4().makeTranslation(0, len / 2, 0)));
  }
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'plant' };
}
/** Worn sofa, back to the wall. */
function sofa(map: GameMap, c: Cluster): Item {
  const a = againstWall(map, c), f = new Frame(a.x, c.level * H, a.z, a.yaw), L = a.len - 0.1;
  f.box('dark', 0, 0.12, 0, L, 0.16, 0.8); f.box('cloth', 0, 0.3, 0.04, L - 0.3, 0.2, 0.7);
  f.box('cloth', 0, 0.62, -0.32, L - 0.1, 0.5, 0.18);
  for (const s of [-1, 1]) f.box('cloth', s * (L / 2 - 0.09), 0.45, 0, 0.18, 0.4, 0.8);
  for (let k = 0; k < Math.round(L); k++) f.box('cloth', -L / 2 + 0.15 + (k + 0.5) * ((L - 0.3) / Math.round(L)), 0.43, 0.06, (L - 0.3) / Math.round(L) - 0.04, 0.08, 0.6);
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'sofa' };
}
/** Counter / lab bench: cupboards under a top, back to the wall; a sink every few metres. */
function counter(map: GameMap, c: Cluster): Item {
  const a = againstWall(map, c), f = new Frame(a.x, c.level * H, a.z, a.yaw), L = a.len - 0.04;
  f.box('cabinet', 0, 0.45, -0.1, L, 0.86, 0.66); f.box('wood', 0, 0.92, -0.08, L, 0.05, 0.74);
  for (let k = 0; k < a.len; k++) { const x = -a.len / 2 + k + 0.5; f.box('dark', x, 0.45, 0.235, 0.012, 0.7, 0.01); f.box('metal', x + 0.15, 0.7, 0.245, 0.1, 0.02, 0.02); }
  for (let k = 1; k < a.len; k += 4) { const x = -a.len / 2 + k + 0.5; f.box('metal', x, 0.95, -0.08, 0.5, 0.02, 0.4); f.box('dark', x, 0.955, -0.08, 0.4, 0.012, 0.3); f.leg('metal', x, 0.95, -0.3, 0.3, 0.015); }
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'counter' };
}
/** Glass trophy case. */
function showcase(map: GameMap, c: Cluster, R: Rng): Item {
  const a = againstWall(map, c), f = new Frame(a.x, c.level * H, a.z, a.yaw), L = a.len - 0.1;
  f.box('wood', 0, 0.35, -0.15, L, 0.7, 0.6); f.box('wood', 0, 1.97, -0.15, L, 0.06, 0.6);
  for (const s of [-1, 1]) f.box('wood', s * (L / 2 - 0.03), 1.33, -0.15, 0.06, 1.22, 0.6);
  f.box('wood', 0, 1.33, -0.43, L, 1.22, 0.04); f.box('glass', 0, 1.33, 0.14, L - 0.1, 1.2, 0.01);
  for (const y of [0.71, 1.3]) { f.box('glass', 0, y, -0.15, L - 0.1, 0.02, 0.55); for (let k = 0; k < 5; k++) if (R.next() < 0.7) f.leg('metal', -L / 2 + 0.25 + k * (L - 0.5) / 4, y + 0.01, -0.15, R.range(0.15, 0.32), 0.05); }
  return { cells: c.cells, level: c.level, pieces: f.pieces, kind: 'showcase' };
}
/** Anatomy skeleton on its stand. */
function skeleton(p: Prop, R: Rng): Item {
  const f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, R.range(0, 6.3));
  f.box('dark', 0, 0.03, 0, 0.5, 0.06, 0.5); f.leg('metal', 0, 0, -0.12, 1.75, 0.015);
  f.box('cabinet', 0, 1.68, 0, 0.15, 0.2, 0.17); f.box('dark', 0, 1.66, 0.075, 0.1, 0.04, 0.03);
  f.box('cabinet', 0, 1.25, 0, 0.03, 0.6, 0.03);
  for (let k = 0; k < 6; k++) f.box('cabinet', 0, 1.47 - k * 0.07, 0.03, 0.3 - Math.abs(k - 2) * 0.03, 0.025, 0.18);
  f.box('cabinet', 0, 0.95, 0, 0.3, 0.1, 0.14);
  for (const s of [-1, 1]) {
    f.box('cabinet', s * 0.2, 1.3, 0, 0.03, 0.32, 0.03); f.box('cabinet', s * 0.22, 0.98, 0.02, 0.025, 0.3, 0.025);
    f.box('cabinet', s * 0.09, 0.68, 0, 0.035, 0.42, 0.035); f.box('cabinet', s * 0.09, 0.27, 0, 0.03, 0.4, 0.03);
  }
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'skeleton' };
}
/** Music stand. */
function stand(p: Prop, R: Rng): Item {
  const f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, R.range(-0.4, 0.4) + Math.PI);
  for (let k = 0; k < 3; k++) f.box('metal', 0, 0.06, 0, 0.02, 0.02, 0.36, new THREE.Matrix4().makeRotationY(k * 2.1));
  f.leg('metal', 0, 0, 0, 1.1, 0.012);
  const tilt = new THREE.Matrix4().makeTranslation(0, 1.15, 0).multiply(new THREE.Matrix4().makeRotationX(-0.35));
  f.box('dark', 0, 0, 0, 0.5, 0.34, 0.01, tilt); f.box('cloth', 0.02, 0.01, 0.01, 0.42, 0.28, 0.004, tilt);
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces, kind: 'stand' };
}

const isRect = (c: Cluster) => c.cells.length === (c.x1 - c.x0 + 1) * (c.z1 - c.z0 + 1);
/** Non-rectangular blocks fall apart into one-cell clusters so nothing spills into a cell that isn't theirs. */
const rects = (cs: Cluster[]) => cs.flatMap((c) => (isRect(c) ? [c] : c.cells.map(([x, z]) => ({ ...c, cells: [[x, z]] as [number, number][], x0: x, x1: x, z0: z, z1: z }))));

function layout(map: GameMap, R: Rng): Item[] {
  const items: Item[] = [];
  for (const p of map.props) if (p.kind === 'desk') items.push(desk(map, p, R));
  for (const c of clusters(map, ['shelf'])) for (const p of map.props) if (p.kind === 'shelf' && p.level === c.level && c.cells.some(([x, z]) => x === p.cx && z === p.cz)) items.push(shelf(map, c, p, R));
  for (const c of rects(clusters(map, ['bed']))) items.push(bed(map, c));
  for (const c of rects(clusters(map, ['table']))) items.push(tableCluster(map, c, R));
  for (const c of rects(clusters(map, ['bench']))) items.push(...benchCluster(c));
  for (const c of rects(clusters(map, ['pillar']))) items.push(pillarCluster(c));
  for (const c of rects(clusters(map, ['piano']))) items.push(piano(map, c));
  for (const c of rects(clusters(map, ['planter']))) items.push(planter(c, R));
  for (const p of map.props) {
    if (p.kind === 'post') items.push(post(p));
    else if (p.kind === 'bin') items.push(bin(map, p, R));
    else if (p.kind === 'fountain') items.push(fountain(map, p));
    else if (p.kind === 'plant') items.push(plant(p, R));
    else if (p.kind === 'skeleton') items.push(skeleton(p, R));
    else if (p.kind === 'stand') items.push(stand(p, R));
  }
  for (const c of rects(clusters(map, ['cabinet']))) items.push(cabinets(map, c, R));
  for (const c of rects(clusters(map, ['sofa']))) items.push(sofa(map, c));
  for (const c of rects(clusters(map, ['counter']))) items.push(counter(map, c));
  for (const c of rects(clusters(map, ['showcase']))) items.push(showcase(map, c, R));
  return items;
}

const geoOf = (p: Piece) => (p.cyl ? new THREE.CylinderGeometry(p.size[0], p.size[0], p.size[1], 6) : new THREE.BoxGeometry(...p.size));

export function buildFurniture(map: GameMap, B: Record<Mat, GeoBuilder>, R: Rng): void {
  for (const it of layout(map, R)) for (const p of it.pieces) B[p.mat].add(geoOf(p), p.m);
}

/** Bounding box of every generated piece of furniture (same layout as `buildFurniture`, no geometry kept). */
export function furnitureBoxes(map: GameMap, seed = 4242): { kind?: string; cells: [number, number][]; level: number; min: [number, number, number]; max: [number, number, number] }[] {
  const R = rng(seed);
  const v = new THREE.Vector3();
  return layout(map, R).map((it) => {
    const box = new THREE.Box3();
    for (const p of it.pieces) {
      const [sx, sy, sz] = p.cyl ? [p.size[0] * 2, p.size[1], p.size[0] * 2] : p.size;
      for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const c of [-0.5, 0.5]) box.expandByPoint(v.set(a * sx, b * sy, c * sz).applyMatrix4(p.m));
    }
    return { kind: it.kind, cells: it.cells, level: it.level, min: box.min.toArray() as [number, number, number], max: box.max.toArray() as [number, number, number] };
  });
}
