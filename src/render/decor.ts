import * as THREE from 'three';
import { GameMap, H, W, SOLID, FLOOR, B_NONE, B_PROP, idx, type Zone } from '../sim/map';
import type { Rng } from '../sim/rng';
import type { GeoBuilder } from './builder';
import { deskFacing } from './furniture';

/** Room dressing that never blocks the way: things on the walls and litter on the floor. */
export type DecorMat = 'board' | 'paper' | 'cork' | 'red' | 'wood' | 'metal' | 'cloth' | 'dark' | 'cabinet';
interface Piece { mat: DecorMat; size: [number, number, number]; cyl: boolean; m: THREE.Matrix4 }
export interface DecorItem { kind: string; zone: number; level: number; box: THREE.Box3; pieces: Piece[]; wall?: { dx: number; dz: number; cells: [number, number][] } }

/** A wall run: room cells in a line whose neighbour in direction (dx,dz) is solid wall. */
interface Run { zone: Zone; dx: number; dz: number; cells: [number, number][]; used: [number, number][] }

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

class Mount {
  readonly pieces: Piece[] = [];
  constructor(private base: THREE.Matrix4) {}
  /** box centred at (x along the wall, y up, z out of the wall) */
  box(mat: DecorMat, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotZ = 0) {
    const m = this.base.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationZ(rotZ));
    this.pieces.push({ mat, size: [sx, sy, sz], cyl: false, m });
  }
  /** cylinder with its axis out of the wall (clock face) or up (jar, extinguisher) */
  cyl(mat: DecorMat, x: number, y: number, z: number, r: number, h: number, outOfWall = false) {
    let m = this.base.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    if (outOfWall) m = m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    this.pieces.push({ mat, size: [r, h, r], cyl: true, m });
  }
}

function runsOf(map: GameMap, z: Zone): Run[] {
  const runs: Run[] = [], L = z.level;
  const ok = (cx: number, cz: number) => map.zoneOf[L][idx(cx, cz)] === z.id && map.cells[L][idx(cx, cz)] === FLOOR;
  for (const [dx, dz] of DIRS) {
    // walk lines parallel to the wall
    const lines = dx ? W : W;
    for (let a = 0; a < lines; a++) {
      let cur: [number, number][] = [];
      const flush = () => { if (cur.length) runs.push({ zone: z, dx, dz, cells: cur, used: [] }); cur = []; };
      for (let b = 0; b < W; b++) {
        const cx = dx ? a : b, cz = dx ? b : a;
        const wall = ok(cx, cz) && cx + dx >= 0 && cz + dz >= 0 && cx + dx < W && cz + dz < W && map.cells[L][idx(cx + dx, cz + dz)] === SOLID;
        if (wall) cur.push([cx, cz]); else flush();
      }
      flush();
    }
  }
  return runs;
}

const lowOk = (map: GameMap, L: number, [cx, cz]: [number, number]) => { const b = map.block[L][idx(cx, cz)]; return b === B_NONE || b === B_PROP; };

/**
 * Finds `width` metres of free wall on one of the runs (centre placement first) whose cells all allow an item
 * hanging down to `bottom` metres. Returns the cells and the offset of the item's centre along the run.
 */
function spot(map: GameMap, runs: Run[], width: number, bottom: number, R: Rng): { run: Run; at: number; cells: [number, number][] } | null {
  const n = Math.ceil(width - 1e-6);
  for (const run of R.shuffle(runs)) {
    if (run.cells.length < n) continue;
    const starts = [...Array(run.cells.length - n + 1).keys()].sort((a, b) => Math.abs(a + n / 2 - run.cells.length / 2) - Math.abs(b + n / 2 - run.cells.length / 2));
    for (const s of starts) {
      if (run.used.some(([u0, u1]) => s < u1 && s + n > u0)) continue;
      const cells = run.cells.slice(s, s + n);
      if (bottom < 2.1 && !cells.every((c) => lowOk(map, run.zone.level, c))) continue;
      run.used.push([s, s + n]);
      return { run, at: s + n / 2, cells };
    }
  }
  return null;
}

/** Frame on the wall face: x along the wall, y up from the floor, z out into the room. */
function wallBase(run: Run, at: number): THREE.Matrix4 {
  const { dx, dz, cells } = run, [c0x, c0z] = cells[0];
  const along = dx ? [0, 1] : [1, 0];
  const x = c0x + (dx ? 0.5 : 0) + along[0] * at + dx * 0.5, z = c0z + (dz ? 0.5 : 0) + along[1] * at + dz * 0.5;
  // local +z = into the room (-dx,-dz); local +x = along the run (increasing cells) for walls facing ±z, mirrored otherwise
  const yaw = Math.atan2(-dx, -dz);
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, run.zone.level * H, z);
}

type Maker = (m: Mount, R: Rng, w: number) => void;
/** kind → [width (m), lowest point above the floor (m), how to draw it] */
const MAKERS: Record<string, [number, number, Maker]> = {
  blackboard: [4, 0.85, (m, R, w) => {
    m.box('wood', 0, 1.5, 0.02, w, 1.28, 0.04); m.box('board', 0, 1.5, 0.045, w - 0.1, 1.18, 0.01);
    m.box('wood', 0, 0.9, 0.07, w - 0.1, 0.03, 0.08); // chalk tray
    for (let k = 0; k < 9; k++) m.box('paper', R.range(-w / 2 + 0.4, w / 2 - 0.4), R.range(1.05, 1.95), 0.052, R.range(0.15, 0.7), 0.012, 0.004, R.range(-0.08, 0.08));
    m.box('paper', R.range(-1, 1), 0.925, 0.09, 0.08, 0.012, 0.012);
  }],
  clock: [1, 2.35, (m) => {
    m.cyl('dark', 0, 2.6, 0.02, 0.17, 0.04, true); m.cyl('paper', 0, 2.6, 0.042, 0.145, 0.01, true);
    m.box('dark', 0, 2.64, 0.05, 0.012, 0.09, 0.005, 0.5); m.box('dark', 0, 2.62, 0.05, 0.012, 0.06, 0.005, 2.3);
  }],
  corkboard: [2, 1.0, (m, R) => {
    m.box('wood', 0, 1.5, 0.015, 1.3, 0.95, 0.03); m.box('cork', 0, 1.5, 0.035, 1.2, 0.85, 0.01);
    for (let k = 0; k < 6; k++) m.box('paper', R.range(-0.45, 0.45), R.range(1.2, 1.78), 0.043, R.range(0.15, 0.24), R.range(0.18, 0.3), 0.004, R.range(-0.15, 0.15));
  }],
  poster: [1, 1.15, (m, R) => {
    const h = R.range(0.55, 0.8), w = h * 0.72;
    m.box('paper', 0, 1.55, 0.01, w, h, 0.006, R.range(-0.05, 0.05));
    m.box(R.next() < 0.5 ? 'red' : 'dark', 0, 1.55 + h * 0.3, 0.015, w * 0.8, h * 0.18, 0.003);
    for (let k = 0; k < 4; k++) m.box('dark', 0, 1.55 - h * 0.05 - k * h * 0.09, 0.015, w * R.range(0.5, 0.8), 0.015, 0.003);
  }],
  extinguisher: [1, 0.2, (m) => {
    m.box('red', 0, 1.6, 0.01, 0.26, 0.26, 0.01); m.box('paper', 0, 1.6, 0.017, 0.14, 0.03, 0.003);
    m.box('metal', 0, 0.75, 0.04, 0.1, 0.06, 0.08); m.cyl('red', 0, 0.48, 0.11, 0.085, 0.55); m.cyl('dark', 0, 0.8, 0.11, 0.03, 0.09);
    m.box('dark', 0.07, 0.58, 0.18, 0.025, 0.36, 0.025);
  }],
  shelfJars: [2, 1.45, (m, R) => {
    m.box('wood', 0, 1.55, 0.12, 1.3, 0.03, 0.22); for (const s of [-0.5, 0.5]) m.box('metal', s, 1.47, 0.08, 0.03, 0.14, 0.14);
    for (let k = 0; k < 6; k++) { const h = R.range(0.1, 0.24); m.cyl(R.next() < 0.5 ? 'cabinet' : 'dark', -0.55 + k * 0.22 + R.range(-0.03, 0.03), 1.565 + h / 2, 0.12, R.range(0.035, 0.06), h); }
  }],
  medicine: [1, 1.1, (m) => {
    m.box('cabinet', 0, 1.5, 0.08, 0.6, 0.75, 0.16); m.box('dark', 0, 1.5, 0.165, 0.5, 0.62, 0.01);
    m.box('red', 0, 1.5, 0.172, 0.16, 0.05, 0.004); m.box('red', 0, 1.5, 0.172, 0.05, 0.16, 0.004);
  }],
  eyechart: [1, 1.1, (m) => {
    m.box('paper', 0, 1.6, 0.01, 0.45, 0.85, 0.006);
    for (let k = 0; k < 7; k++) m.box('dark', 0, 1.92 - k * 0.1, 0.015, 0.3 - k * 0.035, 0.05 - k * 0.005, 0.003);
  }],
  periodic: [2, 1.05, (m) => {
    m.box('paper', 0, 1.6, 0.01, 1.6, 1.0, 0.006);
    for (let r = 0; r < 7; r++) for (let c = 0; c < 18; c++) {
      if (r === 0 && c > 0 && c < 17) continue; if (r < 3 && c > 1 && c < 12) continue;
      m.box(c < 2 ? 'red' : c > 11 ? 'board' : 'dark', -0.72 + c * 0.085, 1.95 - r * 0.11, 0.015, 0.07, 0.09, 0.003);
    }
  }],
  banner: [2, 0.95, (m, R) => {
    m.box('metal', 0, 2.95, 0.04, 1.3, 0.03, 0.03);
    m.box('cloth', 0, 2.0, 0.03, 1.1, 1.85, 0.01, R.range(-0.02, 0.02)); m.box('red', 0, 2.25, 0.037, 0.6, 0.6, 0.004, 0.785);
  }],
  trophies: [2, 1.35, (m, R) => {
    m.box('wood', 0, 1.45, 0.13, 1.6, 0.04, 0.24); m.box('wood', 0, 1.95, 0.13, 1.6, 0.04, 0.24);
    for (const y of [1.47, 1.97]) for (let k = 0; k < 5; k++) { if (R.next() < 0.25) continue; const x = -0.64 + k * 0.32; m.box('dark', x, y + 0.04, 0.13, 0.1, 0.06, 0.08); m.cyl('metal', x, y + 0.17, 0.13, 0.05, 0.2); }
  }],
  hooks: [2, 0.95, (m, R) => {
    m.box('wood', 0, 1.65, 0.015, 1.6, 0.09, 0.03);
    for (let k = 0; k < 6; k++) {
      const x = -0.65 + k * 0.26; m.box('metal', x, 1.65, 0.06, 0.02, 0.02, 0.07);
      if (R.next() < 0.45) m.box(R.next() < 0.5 ? 'cloth' : 'dark', x, 1.3, 0.07, 0.34, 0.7, 0.08, R.range(-0.06, 0.06));
    }
  }],
  mirror: [1, 1.0, (m) => { m.box('metal', 0, 1.55, 0.01, 0.62, 0.95, 0.02); m.box('cabinet', 0, 1.55, 0.024, 0.56, 0.88, 0.005); }],
  menu: [2, 1.2, (m, R) => {
    m.box('wood', 0, 1.8, 0.02, 1.5, 0.95, 0.04); m.box('board', 0, 1.8, 0.045, 1.4, 0.85, 0.01);
    for (let k = 0; k < 6; k++) m.box('paper', R.range(-0.25, 0.1), 2.1 - k * 0.12, 0.052, R.range(0.4, 0.9), 0.014, 0.004);
  }],
  staffposter: [1, 1.1, (m) => {
    m.box('paper', 0, 1.6, 0.01, 0.6, 0.8, 0.006);
    for (let g = 0; g < 2; g++) for (let k = 0; k < 5; k++) m.box('dark', 0, 1.85 - g * 0.3 - k * 0.03, 0.015, 0.5, 0.005, 0.003);
    for (let k = 0; k < 8; k++) m.cyl('dark', -0.2 + k * 0.055, 1.8 - (k % 3) * 0.03, 0.016, 0.012, 0.004, true);
  }],
};

/** What hangs in each kind of room: [kind, how many]. Classrooms also get the blackboard on their front wall. */
const DRESS: Record<string, [string, number][]> = {
  class: [['clock', 1], ['corkboard', 1], ['hooks', 1], ['poster', 3]],
  office: [['corkboard', 2], ['clock', 1], ['poster', 3], ['shelfJars', 1]],
  reception: [['corkboard', 1], ['clock', 1], ['poster', 2], ['banner', 1]],
  lobby: [['banner', 2], ['trophies', 1], ['corkboard', 1], ['clock', 1], ['extinguisher', 1]],
  infirmary: [['medicine', 2], ['eyechart', 1], ['poster', 2], ['clock', 1], ['extinguisher', 1]],
  library: [['poster', 3], ['clock', 1], ['corkboard', 1]],
  lab: [['periodic', 1], ['shelfJars', 3], ['extinguisher', 1], ['poster', 1], ['clock', 1]],
  music: [['staffposter', 3], ['clock', 1], ['corkboard', 1]],
  locker: [['mirror', 2], ['hooks', 2], ['poster', 2], ['clock', 1]],
  hall: [['menu', 1], ['clock', 1], ['poster', 3], ['corkboard', 1], ['extinguisher', 1]],
  storage: [['shelfJars', 2], ['extinguisher', 1], ['corkboard', 1], ['clock', 1]],
  toilet: [['mirror', 2], ['hooks', 1], ['poster', 1], ['clock', 1]],
  corridor: [['corkboard', 1], ['extinguisher', 1], ['poster', 1]],
};
/** loose papers (and books in the library) per room type */
const LITTER: Record<string, number> = { class: 8, office: 14, reception: 8, lobby: 5, infirmary: 5, library: 14, lab: 6, music: 5, locker: 4, hall: 10, storage: 6, toilet: 2, corridor: 3 };

function boxOf(pieces: Piece[]): THREE.Box3 {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of pieces) {
    const [sx, sy, sz] = p.cyl ? [p.size[0] * 2, p.size[1], p.size[0] * 2] : p.size;
    for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const c of [-0.5, 0.5]) box.expandByPoint(v.set(a * sx, b * sy, c * sz).applyMatrix4(p.m));
  }
  return box;
}

export function decorItems(map: GameMap, R: Rng): DecorItem[] {
  const out: DecorItem[] = [];
  const hang = (runs: Run[], z: Zone, kind: string) => {
    const [w, bottom, make] = MAKERS[kind], s = spot(map, runs, w, bottom, R);
    if (!s) return;
    const width = kind === 'blackboard' ? Math.min(4, s.cells.length) - 0.3 : w;
    const m = new Mount(wallBase(s.run, s.at)); make(m, R, width);
    out.push({ kind, zone: z.id, level: z.level, pieces: m.pieces, box: boxOf(m.pieces), wall: { dx: s.run.dx, dz: s.run.dz, cells: s.cells } });
  };
  for (const z of map.zones) {
    const type = z.kind === 'corridor' ? 'corridor' : z.type, dress = DRESS[type];
    if (!dress) continue;
    const runs = runsOf(map, z);
    if (type === 'class') {
      const desk = map.props.find((p) => p.kind === 'desk' && p.level === z.level && map.zoneOf[p.level][idx(p.cx, p.cz)] === z.id);
      if (desk) {
        const [fx, fz] = deskFacing(map, desk), front = runs.filter((r) => r.dx === fx && r.dz === fz).sort((a, b) => b.cells.length - a.cells.length);
        if (front.length) hang([front[0]], z, 'blackboard');
      }
    }
    for (const [kind, n] of dress) for (let k = 0; k < (z.kind === 'corridor' && z.free.length < 40 ? 0 : n); k++) hang(runs, z, kind);
    // litter on free floor
    const free = R.shuffle(z.free.filter((i) => map.block[z.level][i] === B_NONE)), y = z.level * H;
    for (let k = 0; k < Math.min(LITTER[type] ?? 0, free.length); k++) {
      const i = free[k], cx = i % W, cz = Math.floor(i / W);
      const book = type === 'library' && R.next() < 0.6, size: [number, number, number] = book ? [0.17, 0.04, 0.24] : [0.21, 0.003, 0.3];
      const m = new THREE.Matrix4().makeRotationY(R.range(0, Math.PI * 2)).setPosition(cx + R.range(0.25, 0.75), y + size[1] / 2 + 0.004, cz + R.range(0.25, 0.75));
      const pieces: Piece[] = [{ mat: book ? (R.next() < 0.5 ? 'cloth' : 'dark') : 'paper', size, cyl: false, m }];
      out.push({ kind: book ? 'book' : 'paper', zone: z.id, level: z.level, pieces, box: boxOf(pieces) });
    }
  }
  return out;
}

export function buildDecor(map: GameMap, B: Record<DecorMat, GeoBuilder>, R: Rng): void {
  for (const it of decorItems(map, R)) for (const p of it.pieces) {
    const g = p.cyl ? new THREE.CylinderGeometry(p.size[0], p.size[0], p.size[1], 10) : new THREE.BoxGeometry(...p.size);
    B[p.mat].add(g, p.m);
  }
}
