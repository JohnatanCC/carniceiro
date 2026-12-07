import { B_NONE, B_WIRE, FLOOR, H, W, idx, type GameMap } from './map';
import { RADIUS } from './body';

/**
 * O Zelador, the second nightmare: slower than the Carniceiro, he drags a great blade. Holding the power button puts
 * the blade on the floor: he walks slower still, turns heavily, and every floor cell he crosses is left strung with
 * wire (the trail). A dreamer who touches the trail standing up makes a noise and is slowed for a moment.
 * With the blade down, the attack button spends a charge on a burst: red wire, BURST_W m wide, runs straight ahead one cell (1 m) every
 * BURST_STEP s, up to BURST_RANGE m or the first thing in the way, cutting whoever stands where it comes up, and where
 * it ends a fence of wire rises from floor to ceiling, FENCE_W m wide across its path, for FENCE_LIFE s.
 */
export type PesKind = 'carniceiro' | 'zelador';
/** the order is the wire format: new kinds go at the end */
export const PES_KINDS: PesKind[] = ['carniceiro', 'zelador'];
export const PES_NAMES: Record<PesKind, string> = { carniceiro: 'O Carniceiro', zelador: 'O Zelador' };

/** his speed as a multiple of a dreamer's run, free and with the blade down; how much of the mouse's turn is left then */
export const ZEL_SPEED = 1.08, ZEL_DRAG = 0.92, DRAG_SENS = 0.45;
export const WIRE_LIFE = 45, WIRE_MAX = 60, WIRE_SLOW = 0.5, WIRE_SLOW_TIME = 0.6, WIRE_GAP = 1, WIRE_NOISE = 28;
export const BURST_RANGE = 20, BURST_STEP = 0.12, BURST_W = 2.5, BURST_CHARGES = 2, BURST_GAP = 4, BURST_RECHARGE = 8, FENCE_W = 5, FENCE_LIFE = 8;
/** a fence sinks for its last FENCE_SINK s, and sinking it blocks nothing; it goes at once when its own Zelador comes within FENCE_OPEN m of a cell of it */
export const FENCE_SINK = 0.4, FENCE_OPEN = 2.2;
/** seconds a burst's wire stays red (and outside the trail's limit) before it is trail like any other */
export const RED_TIME = 8;

/** the Zelador's own clocks: blade down, charges left, seconds until the next burst is allowed, seconds into the recharge of one charge */
export interface WireState { down: boolean; charges: number; gap: number; recharge: number }
export const newWireState = (): WireState => ({ down: false, charges: BURST_CHARGES, gap: 0, recharge: 0 });

export interface Wire { level: number; cx: number; cz: number; t: number; /** from a burst */ red: boolean }
export interface Burst { owner: string; level: number; x: number; z: number; dx: number; dz: number; /** metres run */ n: number; t: number; /** the last cell strung on its line */ cx: number; cz: number; /** every cell it has strung (each comes up once) */ done: Set<number> }
export interface Fence { level: number; cells: [number, number][]; t: number; /** the Zelador whose burst raised it */ owner: string }

/** The wire on the floors of a match: the trail, the bursts on their way and the fences standing. */
export class Wires {
  wires: Wire[] = []; bursts: Burst[] = []; fences: Fence[] = [];
  constructor(private map: GameMap) {}

  at(level: number, cx: number, cz: number): Wire | undefined { return this.wires.find((w) => w.level === level && w.cx === cx && w.cz === cz); }
  /** A floor cell wire can lie on: open floor, no stairs, nothing standing there. */
  private open(level: number, cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= W || cz >= W) return false;
    const c = idx(cx, cz);
    return this.map.cells[level][c] === FLOOR && this.map.block[level][c] === B_NONE && !this.map.ramp[c];
  }
  /** Strings a cell (again: the wire there is new once more). False where no wire can lie. */
  lay(level: number, cx: number, cz: number, red = false): boolean {
    if (!this.open(level, cx, cz)) return false;
    const old = this.at(level, cx, cz);
    if (old) { old.t = 0; old.red = old.red || red; return true; }
    this.wires.push({ level, cx, cz, t: 0, red });
    this.trim();
    return true;
  }
  /** Over the limit, the oldest of the trail goes (a cell strung again is new again). */
  private trim() {
    for (let n = this.wires.filter((w) => !w.red).length; n > WIRE_MAX; n--) {
      let old = -1;
      this.wires.forEach((w, i) => { if (!w.red && (old < 0 || w.t > this.wires[old].t)) old = i; });
      this.wires.splice(old, 1);
    }
  }
  /** A burst from (x, z) along (dx, dz), a unit vector. */
  start(owner: string, level: number, x: number, z: number, dx: number, dz: number) {
    this.bursts.push({ owner, level, x, z, dx, dz, n: 0, t: 0, cx: Math.floor(x), cz: Math.floor(z), done: new Set([idx(Math.floor(x), Math.floor(z))]) });
  }
  /**
   * `dt` later: wire grows old and goes, bursts run on (`erupt` is called for each new cell they string), and each
   * burst that ends leaves its fence, which never closes on a body (`bodies`: everyone standing in the school) and
   * gives way to the Zelador who raised it (`owners`: the Zeladors, by the id their bursts carry).
   */
  update(dt: number, erupt: (level: number, cx: number, cz: number, owner: string, /** the cell on the burst's line (the ones beside it come up with it) */ centre: boolean) => void, bodies: { x: number; y: number; z: number }[], owners: { id: string; x: number; y: number; z: number }[] = []) {
    for (const w of this.wires) w.t += dt;
    this.wires = this.wires.filter((w) => w.t < WIRE_LIFE);
    let faded = false;
    for (const w of this.wires) if (w.red && w.t >= RED_TIME) { w.red = false; faded = true; }
    if (faded) this.trim();
    for (const f of this.fences) f.t += dt;
    // his own fence does not stand in his way: near it, it sinks
    for (const f of this.fences) if (f.t < FENCE_LIFE - FENCE_SINK && owners.some((o) => o.id === f.owner && Math.abs(o.y - f.level * H) < 1.5 && f.cells.some(([cx, cz]) => Math.hypot(o.x - cx - 0.5, o.z - cz - 0.5) < FENCE_OPEN))) f.t = FENCE_LIFE - FENCE_SINK;
    for (const f of this.fences) if (f.t >= FENCE_LIFE - FENCE_SINK - 1e-9) for (const [cx, cz] of f.cells) if (this.map.block[f.level][idx(cx, cz)] === B_WIRE) this.map.block[f.level][idx(cx, cz)] = B_NONE;
    this.fences = this.fences.filter((f) => f.t < FENCE_LIFE);
    // a standing fence: whoever turns up inside a cell of it (reborn there, out of a locker) opens that cell; a cell
    // something else took and gave back (a barricade dropped on it and broken) is wire again
    for (const f of this.fences) f.cells = f.cells.filter(([cx, cz]) => {
      const c = idx(cx, cz), b = this.map.block[f.level];
      if (bodies.some((p) => Math.abs(p.y - f.level * H) < 1.5 && Math.floor(p.x) === cx && Math.floor(p.z) === cz)) { if (b[c] === B_WIRE) b[c] = B_NONE; return false; }
      if (b[c] === B_NONE && f.t < FENCE_LIFE - FENCE_SINK - 1e-9) b[c] = B_WIRE;
      return true;
    });
    for (const b of this.bursts) {
      b.t += dt;
      while (b.n < BURST_RANGE && b.t >= (b.n + 1) * BURST_STEP - 1e-9) {
        const k = b.n + 1, cx = Math.floor(b.x + b.dx * k), cz = Math.floor(b.z + b.dz * k);
        if (cx !== b.cx || cz !== b.cz) {
          if (!this.lay(b.level, cx, cz, true)) { b.n = Infinity; break; }
          b.cx = cx; b.cz = cz;
          if (!b.done.has(idx(cx, cz))) { b.done.add(idx(cx, cz)); erupt(b.level, cx, cz, b.owner, true); }
          // the strip is BURST_W wide, in whole floor cells: the line's cell and those within BURST_W / 2 of it on each
          // side (2.5 m: one a side), each side as far as the floor is open, so it never comes up behind a wall
          for (const side of [-1, 1]) for (let j = 1; j <= BURST_W / 2; j++) {
            const sx = Math.floor(b.x + b.dx * k - b.dz * side * j), sz = Math.floor(b.z + b.dz * k + b.dx * side * j);
            if ((sx !== cx || sz !== cz) && !this.lay(b.level, sx, sz, true)) break;
            if (!b.done.has(idx(sx, sz))) { b.done.add(idx(sx, sz)); erupt(b.level, sx, sz, b.owner, false); }
          }
        }
        b.n = k;
      }
      if (b.n >= BURST_RANGE) this.fence(b, bodies);
    }
    this.bursts = this.bursts.filter((b) => b.n < BURST_RANGE);
  }
  /**
   * A shot: every standing fence it reaches (`hit` > 0 at some point of a cell of it) comes down whole. Returns a
   * cell of each fence felled, for the sound.
   */
  shoot(hit: (x: number, z: number, y: number) => number): { x: number; y: number; z: number }[] {
    const out: { x: number; y: number; z: number }[] = [];
    for (const f of this.fences) {
      if (f.t >= FENCE_LIFE - FENCE_SINK) continue;
      const c = f.cells.find(([cx, cz]) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([ox, oz]) => hit(cx + 0.5 + ox, cz + 0.5 + oz, f.level * H) > 0));
      if (!c) continue;
      f.t = FENCE_LIFE - FENCE_SINK; out.push({ x: c[0] + 0.5, y: f.level * H, z: c[1] + 0.5 });
      for (const [cx, cz] of f.cells) if (this.map.block[f.level][idx(cx, cz)] === B_WIRE) this.map.block[f.level][idx(cx, cz)] = B_NONE;
    }
    return out;
  }
  /** The fence where a burst ended: across its path, up to FENCE_W cells centred on the last one, stopped by walls and furniture. */
  private fence(b: Burst, bodies: { x: number; y: number; z: number }[]) {
    const alongX = Math.abs(b.dx) >= Math.abs(b.dz), half = (FENCE_W - 1) / 2, cells: [number, number][] = [];
    const free = (cx: number, cz: number) => !bodies.some((p) => Math.abs(p.y - b.level * H) < 1.5 && p.x > cx - RADIUS && p.x < cx + 1 + RADIUS && p.z > cz - RADIUS && p.z < cz + 1 + RADIUS);
    for (const dir of [0, 1, -1]) for (let k = dir === 0 ? 0 : 1; k <= (dir === 0 ? 0 : half); k++) {
      const cx = b.cx + (alongX ? 0 : dir * k), cz = b.cz + (alongX ? dir * k : 0);
      if (!this.open(b.level, cx, cz)) break;
      if (free(cx, cz)) cells.push([cx, cz]);
    }
    for (const [cx, cz] of cells) this.map.block[b.level][idx(cx, cz)] = B_WIRE;
    if (cells.length) this.fences.push({ level: b.level, cells, t: 0, owner: b.owner });
  }

  /** flat, level, cx, cz, red, age each (the wire) and level, cx, cz, age each (the fence cells) */
  pack(): { wires: number[]; fences: number[] } {
    return { wires: this.wires.flatMap((w) => [w.level, w.cx, w.cz, w.red ? 1 : 0, Math.round(w.t * 10) / 10]), fences: this.fences.flatMap((f) => f.cells.flatMap(([cx, cz]) => [f.level, cx, cz, Math.round(f.t * 10) / 10])) };
  }
}
/** A fence between two points of a floor? Sight and shots pass it; a blade does not. */
export function wireBetween(m: GameMap, level: number, x0: number, z0: number, x1: number, z1: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2)), b = m.block[level];
  for (let k = 0; k <= n; k++) if (b?.[idx(Math.floor(x0 + (x1 - x0) * k / n), Math.floor(z0 + (z1 - z0) * k / n))] === B_WIRE) return true;
  return false;
}
/** The wire of a world state, as the view draws it. */
export function wireList(w: { wires?: number[] }): Wire[] {
  const s = w.wires ?? [], out: Wire[] = [];
  for (let i = 0; i + 4 < s.length; i += 5) out.push({ level: s[i], cx: s[i + 1], cz: s[i + 2], red: s[i + 3] === 1, t: s[i + 4] });
  return out;
}
/** The fence cells of a world state: level, cx, cz, age. */
export function fenceList(w: { fences?: number[] }): { level: number; cx: number; cz: number; t: number }[] {
  const s = w.fences ?? [], out: { level: number; cx: number; cz: number; t: number }[] = [];
  for (let i = 0; i + 3 < s.length; i += 4) out.push({ level: s[i], cx: s[i + 1], cz: s[i + 2], t: s[i + 3] });
  return out;
}
/** Puts the host's fences on a guest's map: those cells block, and no others do for wire. */
export function applyFences(m: GameMap, w: { fences?: number[] }): void {
  for (const l of [0, 1]) { const b = m.block[l]; for (let i = 0; i < b.length; i++) if (b[i] === B_WIRE) b[i] = B_NONE; }
  for (const f of fenceList(w)) { if (f.t >= FENCE_LIFE - FENCE_SINK - 1e-9) continue; const c = idx(f.cx, f.cz); if (m.block[f.level]?.[c] === B_NONE) m.block[f.level][c] = B_WIRE; }
}
