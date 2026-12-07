import { type GameMap, buildMap, surface, levelOf, idx, W, H, FLOOR, B_NONE } from './map';
import { type Body, type Vault, stepBody, windowAhead, vaultWindow } from './body';
import type { Input } from './game';
import type { Side } from './side';

/**
 * A multiplayer match, as the host runs it: every player's body on the same map, moved one fixed step at a time
 * by the inputs that player sent. This first match is movement only: no AI, no interactions beyond vaulting.
 */
export const SIM_DT = 1 / 60;
/** the most made-up steps a player can owe (half a second); a longer stall is played out when the inputs come */
export const MAX_OWED = 30;
/** inputs a player may have waiting (0.1 s); more, after a stall of the host, are played as skipped so the delay does not last */
export const MAX_QUEUE = 6;
const PRESSES = ['interactPressed', 'skillPressed', 'firePressed', 'reloadPressed'] as const;

export interface MPlayer {
  id: string; side: Side; body: Body;
  /** highest input seq applied */
  ack: number;
  /** inputs waiting, the last of them numbered `qseq` */
  queue: Input[]; qseq: number;
  /** steps made up while the queue was empty: that many late inputs are skipped when they arrive */
  owed: number;
  last: Input;
}
export interface SnapPlayer { id: string; side: Side; x: number; y: number; z: number; yaw: number; moving: boolean; running: boolean; sneaking: boolean; vault: Vault | null; ack: number }
export interface Snap { t: number; players: SnapPlayer[] }

/** One fixed step of one player: walk, then vault the window ahead on a fresh interact press. */
export function stepPlayer(m: GameMap, b: Body, i: Input): void {
  stepBody(m, b, i, SIM_DT);
  if (!b.vault && i.interactPressed) { const w = windowAhead(m, b); if (w) vaultWindow(m, b, w, i.run); }
}

const held = (i: Input): Input => ({ ...i, interactPressed: false, skillPressed: false, firePressed: false, reloadPressed: false });

/**
 * `n` distinct free floor cells (no ramp, nothing standing there) on `near`'s floor, the nearest to it by walking
 * the grid; as cell centres.
 */
export function spawnPoints(m: GameMap, n: number, near: { x: number; z: number; y?: number }): { x: number; y: number; z: number }[] {
  const l = levelOf(near.y ?? 0);
  const free = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < W && cz < W && m.cells[l][idx(cx, cz)] === FLOOR && m.block[l][idx(cx, cz)] === B_NONE && !m.ramp[idx(cx, cz)];
  const out: { x: number; y: number; z: number }[] = [];
  const seen = new Uint8Array(W * W);
  const start: [number, number] = [Math.floor(near.x), Math.floor(near.z)];
  const q: [number, number][] = [start]; seen[idx(...start)] = 1;
  for (let k = 0; k < q.length && out.length < n; k++) {
    const [cx, cz] = q[k];
    if (free(cx, cz)) out.push({ x: cx + 0.5, y: surface(m, cx + 0.5, cz + 0.5, l * H) ?? l * H, z: cz + 0.5 });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= W || seen[idx(nx, nz)] || m.cells[l][idx(nx, nz)] !== FLOOR) continue;
      seen[idx(nx, nz)] = 1; q.push([nx, nz]);
    }
  }
  return out;
}

export class Match {
  map: GameMap; players = new Map<string, MPlayer>(); time = 0;
  constructor(seed: number, members: { id: string; side: Side }[]) {
    this.map = buildMap(seed);
    const place = (side: Side, near: { x: number; y: number; z: number }) => {
      const list = members.filter((x) => x.side === side), at = spawnPoints(this.map, list.length, near);
      list.forEach((x, k) => {
        const s = at[k] ?? at[0] ?? near;
        const body: Body = { x: s.x, y: s.y, z: s.z, yaw: this.map.spawn.yaw, vault: null, moving: false, running: false, sneaking: false };
        const none: Input = { mx: 0, mz: 0, yaw: body.yaw, run: false, sneak: false, interact: false, interactPressed: false, heal: false, skillPressed: false, light: false, firePressed: false, reloadPressed: false };
        this.players.set(x.id, { id: x.id, side, body, ack: 0, queue: [], qseq: 0, owed: 0, last: none });
      });
    };
    place('sonhador', this.map.spawn);
    place('pesadelo', this.map.monsterSpawn);
  }
  /** Inputs from a player; `seq` numbers the last of them. Ones already queued or applied are skipped. */
  push(id: string, seq: number, inputs: Input[]): void {
    const p = this.players.get(id);
    if (!p) return;
    const first = seq - inputs.length + 1;
    for (let k = 0; k < inputs.length; k++) if (first + k > p.qseq) { p.queue.push(inputs[k]); p.qseq = first + k; }
  }
  /**
   * One SIM_DT: each player takes one queued input, or, with none queued, repeats the last one held (presses do
   * not repeat) and owes it: the late input for that step is skipped, so a player never gets more steps than time.
   */
  step(): void {
    for (const p of this.players.values()) {
      // skipped inputs (owed, or too many waiting) still pass on their presses: a vault is never lost
      const carry: Partial<Input> = {};
      const skip = () => { const x = p.queue.shift()!; for (const k of PRESSES) if (x[k]) carry[k] = true; };
      while (p.owed > 0 && p.queue.length) { skip(); p.owed--; }
      while (p.queue.length > MAX_QUEUE) skip();
      const next = p.queue.shift();
      if (!next && p.qseq > 0) p.owed = Math.min(p.owed + 1, MAX_OWED);
      const i = { ...(next ?? held(p.last)), ...carry };
      p.ack = p.qseq - p.queue.length;
      p.last = i;
      stepPlayer(this.map, p.body, i);
    }
    this.time += SIM_DT;
  }
  remove(id: string): void { this.players.delete(id); }
  snap(): Snap {
    return {
      t: this.time,
      players: [...this.players.values()].map(({ id, side, body: b, ack }) => ({ id, side, x: b.x, y: b.y, z: b.z, yaw: b.yaw, moving: b.moving, running: b.running, sneaking: b.sneaking, vault: b.vault && { ...b.vault }, ack })),
    };
  }
}
