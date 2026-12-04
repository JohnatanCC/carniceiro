import * as THREE from 'three';
import { GameMap, Prop, H, CEIL, idx, isOpen } from '../sim/map';
import { rng, type Rng } from '../sim/rng';
import type { GeoBuilder } from './builder';

/** School furniture, drawn once into the baked world: desks with chairs, teacher's desks, big tables, shelves, beds, piano, benches, pillars. */

type Mat = 'wood' | 'metal' | 'concrete' | 'cloth' | 'dark';
interface Piece { mat: Mat; cyl: boolean; size: [number, number, number]; m: THREE.Matrix4 }
interface Item { cells: [number, number][]; level: number; pieces: Piece[] }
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

/** Where a desk looks: toward the nearest table of its room; with none, toward the nearer end wall on the room's long axis. */
export function deskFacing(map: GameMap, p: Prop): [number, number] {
  const zone = map.zoneOf[p.level][idx(p.cx, p.cz)];
  let best: Prop | null = null, bd = Infinity;
  for (const t of map.props) {
    if (t.kind !== 'table' || t.level !== p.level || map.zoneOf[t.level][idx(t.cx, t.cz)] !== zone) continue;
    const d = Math.hypot(t.cx - p.cx, t.cz - p.cz); if (d < bd) { bd = d; best = t; }
  }
  if (best) {
    const dx = best.cx - p.cx, dz = best.cz - p.cz;
    return Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz)];
  }
  const z = map.zones[zone];
  if (!z) return [0, 1];
  if (z.x1 - z.x0 >= z.z1 - z.z0) return [p.cx - z.x0 <= z.x1 - p.cx ? -1 : 1, 0];
  return [0, p.cz - z.z0 <= z.z1 - p.cz ? -1 : 1];
}

/** Front of a piece standing against a wall: away from the first closed neighbour. */
function backToWall(map: GameMap, p: Prop): [number, number] {
  for (const [dx, dz] of DIRS) if (!isOpen(map, p.level, p.cx + dx, p.cz + dz)) return [-dx, -dz];
  return [0, 1];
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

function tableCluster(c: Cluster, R: Rng): Item {
  const w = c.x1 - c.x0 + 1, d = c.z1 - c.z0 + 1, y = c.level * H;
  if (Math.min(w, d) === 1) { // teacher's desk: long top with a drawer pedestal at one end
    const alongX = w >= d, len = Math.max(w, d) - 0.1;
    const f = new Frame(c.x0 + w / 2, y, c.z0 + d / 2, alongX ? 0 : Math.PI / 2);
    f.box('wood', 0, 0.76, 0, len, 0.045, 0.8);
    f.box('wood', 0, 0.45, -0.36, len - 0.1, 0.5, 0.025); // modesty panel
    const end = len / 2 - 0.24, side = R.next() < 0.5 ? 1 : -1;
    f.box('dark', side * end, 0.37, 0, 0.42, 0.74, 0.7);
    for (const k of [0.15, 0.37, 0.59]) f.box('metal', side * end, k, 0.355, 0.12, 0.02, 0.02);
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

function shelf(map: GameMap, p: Prop, R: Rng): Item {
  const [dx, dz] = backToWall(map, p), f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, yawOf(dx, dz));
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

function bed(map: GameMap, p: Prop): Item {
  const [dx, dz] = backToWall(map, p), f = new Frame(p.cx + 0.5, p.level * H, p.cz + 0.5, yawOf(dx, dz));
  for (const sx of [-0.43, 0.43]) for (const sz of [-0.45, 0.45]) f.leg('metal', sx, 0, sz, sz < 0 ? 0.85 : 0.5, 0.018);
  for (const sx of [-0.43, 0.43]) f.box('metal', sx, 0.3, 0, 0.03, 0.04, 0.9);
  for (const y of [0.55, 0.7, 0.82]) f.box('metal', 0, y, -0.45, 0.86, 0.025, 0.025); // head rail
  f.box('cloth', 0, 0.4, 0.02, 0.82, 0.16, 0.86);
  f.box('cloth', 0, 0.52, -0.3, 0.5, 0.08, 0.2);
  return { cells: [[p.cx, p.cz]], level: p.level, pieces: f.pieces };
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

const isRect = (c: Cluster) => c.cells.length === (c.x1 - c.x0 + 1) * (c.z1 - c.z0 + 1);
/** Non-rectangular blocks fall apart into one-cell clusters so nothing spills into a cell that isn't theirs. */
const rects = (cs: Cluster[]) => cs.flatMap((c) => (isRect(c) ? [c] : c.cells.map(([x, z]) => ({ ...c, cells: [[x, z]] as [number, number][], x0: x, x1: x, z0: z, z1: z }))));

function layout(map: GameMap, R: Rng): Item[] {
  const items: Item[] = [];
  for (const p of map.props) {
    if (p.kind === 'desk') items.push(desk(map, p, R));
    else if (p.kind === 'shelf') items.push(shelf(map, p, R));
    else if (p.kind === 'bed') items.push(bed(map, p));
  }
  for (const c of rects(clusters(map, ['table']))) items.push(tableCluster(c, R));
  for (const c of rects(clusters(map, ['bench']))) items.push(...benchCluster(c));
  for (const c of rects(clusters(map, ['pillar']))) items.push(pillarCluster(c));
  for (const c of rects(clusters(map, ['piano']))) items.push(piano(map, c));
  return items;
}

const geoOf = (p: Piece) => (p.cyl ? new THREE.CylinderGeometry(p.size[0], p.size[0], p.size[1], 6) : new THREE.BoxGeometry(...p.size));

export function buildFurniture(map: GameMap, B: Record<Mat, GeoBuilder>, R: Rng): void {
  for (const it of layout(map, R)) for (const p of it.pieces) B[p.mat].add(geoOf(p), p.m);
}

/** Bounding box of every generated piece of furniture (same layout as `buildFurniture`, no geometry kept). */
export function furnitureBoxes(map: GameMap, seed = 4242): { cells: [number, number][]; level: number; min: [number, number, number]; max: [number, number, number] }[] {
  const R = rng(seed);
  const v = new THREE.Vector3();
  return layout(map, R).map((it) => {
    const box = new THREE.Box3();
    for (const p of it.pieces) {
      const [sx, sy, sz] = p.cyl ? [p.size[0] * 2, p.size[1], p.size[0] * 2] : p.size;
      for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const c of [-0.5, 0.5]) box.expandByPoint(v.set(a * sx, b * sy, c * sz).applyMatrix4(p.m));
    }
    return { cells: it.cells, level: it.level, min: box.min.toArray() as [number, number, number], max: box.max.toArray() as [number, number, number] };
  });
}
