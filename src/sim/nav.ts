import { GameMap, W, H, STEP, FLOOR, B_NONE, B_PALLET, B_LOCKER, B_RUBBLE, B_TALL, idx, rampHeight, levelOf } from './map';

export interface P3 { x: number; y: number; z: number }
const N = W * W;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Nav {
  nodeH = new Float32Array(3 * N).fill(NaN);
  private g = new Float32Array(3 * N);
  private came = new Int32Array(3 * N);
  private state = new Uint8Array(3 * N);
  constructor(public map: GameMap) {
    for (let c = 0; c < N; c++) {
      const r = map.ramp[c];
      if (r) { this.nodeH[2 * N + c] = rampHeight(map.ramps[r - 1], (c % W) + 0.5, ((c / W) | 0) + 0.5); continue; }
      if (map.cells[0][c] === FLOOR) this.nodeH[c] = 0;
      if (map.cells[1][c] === FLOOR) this.nodeH[N + c] = H;
    }
  }
  /** Extra cost of stepping on a node, Infinity when blocked. */
  cost(i: number): number {
    const layer = (i / N) | 0;
    if (layer === 2) return 0;
    const b = this.map.block[layer][i - layer * N];
    return b === B_NONE ? 0 : b === B_PALLET ? 10 : Infinity;
  }
  node(x: number, z: number, y: number): number {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= W || cz >= W) return -1;
    const c = idx(cx, cz);
    let best = -1, bd = 1.3;
    for (let l = 0; l < 3; l++) { const h = this.nodeH[l * N + c]; if (h === h && Math.abs(h - y) < bd) { bd = Math.abs(h - y); best = l * N + c; } }
    return best;
  }
  private okAt(cx: number, cz: number, h: number): boolean {
    const c = idx(cx, cz);
    for (let l = 0; l < 3; l++) { const j = l * N + c, h2 = this.nodeH[j]; if (h2 === h2 && Math.abs(h2 - h) <= STEP && this.cost(j) !== Infinity) return true; }
    return false;
  }
  private nearestFree(i: number): number {
    if (i < 0 || this.cost(i) !== Infinity) return i;
    const c = i % N, cx = c % W, cz = (c / W) | 0, h = this.nodeH[i];
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
      for (let l = 0; l < 3; l++) { const j = l * N + idx(nx, nz), h2 = this.nodeH[j]; if (h2 === h2 && Math.abs(h2 - h) <= STEP && this.cost(j) !== Infinity) return j; }
    }
    return -1;
  }
  /** A* over the grid; cells in `avoid` (one level) are treated as blocked. */
  findPath(from: P3, to: P3, avoid?: { level: number; cells: [number, number][] }): P3[] | null {
    const avoided = avoid ? new Set(avoid.cells.map(([x, z]) => avoid.level * N + idx(x, z))) : null;
    const start = this.nearestFree(this.node(from.x, from.z, from.y));
    const rawGoal = this.node(to.x, to.z, to.y);
    const goal = this.nearestFree(rawGoal);
    if (start < 0 || goal < 0) return null;
    const { g, came, state, nodeH } = this;
    g.fill(Infinity); state.fill(0);
    const gc = goal % N, gx = gc % W, gz = (gc / W) | 0, gh = nodeH[goal];
    const heur = (i: number) => { const c = i % N; const dx = Math.abs((c % W) - gx), dz = Math.abs(((c / W) | 0) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(nodeH[i] - gh) * 2; };
    const heap: number[] = [], hf: number[] = [];
    const push = (i: number, f: number) => { let k = heap.length; heap.push(i); hf.push(f); while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; heap[k] = heap[p]; hf[k] = hf[p]; k = p; } heap[k] = i; hf[k] = f; };
    const pop = () => { const top = heap[0]; const li = heap.pop()!, lf = hf.pop()!; const n = heap.length; if (n) { let k = 0; for (;;) { let ch = 2 * k + 1; if (ch >= n) break; if (ch + 1 < n && hf[ch + 1] < hf[ch]) ch++; if (hf[ch] >= lf) break; heap[k] = heap[ch]; hf[k] = hf[ch]; k = ch; } heap[k] = li; hf[k] = lf; } return top; };
    g[start] = 0; came[start] = -1; push(start, heur(start));
    let found = false;
    while (heap.length) {
      const i = pop();
      if (state[i]) continue;
      state[i] = 1;
      if (i === goal) { found = true; break; }
      const c = i % N, cx = c % W, cz = (c / W) | 0, h = nodeH[i];
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dz = DIRS[d][1], nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
        if (d >= 4 && !(this.okAt(cx + dx, cz, h) && this.okAt(cx, cz + dz, h))) continue;
        const nc = idx(nx, nz);
        // onto or off a stair ramp only straight: cutting that corner the body goes down the ramp's side, below the floor it meant to reach
        if (d >= 4 && (this.map.ramp[c] || this.map.ramp[nc])) continue;
        for (let l = 0; l < 3; l++) {
          const j = l * N + nc, h2 = nodeH[j];
          if (h2 !== h2 || state[j] || Math.abs(h2 - h) > STEP) continue;
          const cst = this.cost(j);
          if (cst === Infinity || avoided?.has(j)) continue;
          const ng = g[i] + (d >= 4 ? 1.414 : 1) + cst;
          if (ng < g[j]) { g[j] = ng; came[j] = i; push(j, ng + heur(j)); }
        }
      }
    }
    if (!found) return null;
    const pts: P3[] = [];
    for (let i = goal; i !== start && i >= 0; i = came[i]) { const c = i % N; pts.push({ x: (c % W) + 0.5, y: nodeH[i], z: ((c / W) | 0) + 0.5 }); }
    pts.reverse();
    if (goal === rawGoal && pts.length) { pts[pts.length - 1].x = to.x; pts[pts.length - 1].z = to.z; }
    // string pulling on flat stretches
    const out: P3[] = [];
    let anchor: P3 = from, k = 0;
    while (k < pts.length) {
      let j = k;
      while (j + 1 < pts.length && Math.abs(pts[j + 1].y - anchor.y) < 0.01 && this.walkLine(anchor, pts[j + 1])) j++;
      out.push(pts[j]); anchor = pts[j]; k = j + 1;
    }
    return out;
  }
  private freeAt(x: number, z: number, y: number): boolean {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= W || cz >= W) return false;
    const c = idx(cx, cz);
    if (this.map.ramp[c]) return false;
    const l = levelOf(y);
    return this.map.cells[l][c] === FLOOR && this.map.block[l][c] === B_NONE;
  }
  /** Straight walkable segment on one flat level, with body margin. */
  walkLine(a: P3, b: P3): boolean {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    const px = (-dz / d) * 0.38, pz = (dx / d) * 0.38, n = Math.ceil(d / 0.25);
    for (let s = 0; s <= n; s++) {
      const x = a.x + (dx * s) / n, z = a.z + (dz * s) / n;
      if (!this.freeAt(x, z, a.y) || !this.freeAt(x + px, z + pz, a.y) || !this.freeAt(x - px, z - pz, a.y)) return false;
    }
    return true;
  }
  /** Line of sight between two points (walls, lockers, rubble and shelves block it). */
  los(a: P3, b: P3): boolean {
    if (Math.abs(a.y - b.y) > 1.3) return false;
    const l = levelOf((a.y + b.y) / 2), m = this.map;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / 0.2));
    for (let s = 1; s < n; s++) {
      const cx = Math.floor(a.x + (dx * s) / n), cz = Math.floor(a.z + (dz * s) / n);
      if (cx < 0 || cz < 0 || cx >= W || cz >= W) return false;
      const c = idx(cx, cz);
      if (m.ramp[c]) continue;
      if (m.cells[l][c] !== FLOOR) return false;
      const bl = m.block[l][c];
      if (bl === B_LOCKER || bl === B_RUBBLE || bl === B_TALL) return false;
    }
    return true;
  }
}
