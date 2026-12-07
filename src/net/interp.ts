import type { Snap } from '../sim/match';

export interface Pose { x: number; y: number; z: number; yaw: number; moving: boolean; running: boolean; sneaking: boolean }

const KEEP = 1;
/** the clock offset is the smallest seen over this long: low enough to ride out jitter, short enough to forget a stall */
const OFFSET_WINDOW = 2;
const lerpAngle = (a: number, b: number, k: number) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

/**
 * The other players, shown `delay` seconds in the past so there is always a snap on each side to blend between.
 * Snaps are placed on the host's own clock (shifted once to ours), so snaps that arrive in a burst still play out
 * at the pace the host made them; past the newest snap a player holds still.
 */
export class Interp {
  private snaps: Pick<Snap, 't' | 'players'>[] = [];
  private offset: number | null = null;
  private offs: { at: number; off: number }[] = [];
  constructor(private delay = 0.1) {}
  push(s: Pick<Snap, 't' | 'players'>, at: number): void {
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.t <= last.t) return;
    this.offs.push({ at, off: at - s.t });
    while (this.offs.length > 1 && this.offs[0].at < at - OFFSET_WINDOW) this.offs.shift();
    this.offset = Math.min(...this.offs.map((o) => o.off));
    this.snaps.push(s);
    while (this.snaps.length > 2 && this.snaps[1].t < s.t - KEEP) this.snaps.shift();
  }
  sample(now: number): Map<string, Pose> {
    const out = new Map<string, Pose>();
    const newest = this.snaps[this.snaps.length - 1];
    if (!newest || this.offset === null) return out;
    const t = now - this.delay - this.offset;
    let a = this.snaps[0], b = a;
    for (let k = 0; k < this.snaps.length; k++) {
      if (this.snaps[k].t <= t) { a = this.snaps[k]; b = this.snaps[k + 1] ?? a; } else break;
    }
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    for (const p of newest.players) {
      const pa = a.players.find((x) => x.id === p.id), pb = b.players.find((x) => x.id === p.id);
      const from = pa ?? pb ?? p, to = pb ?? pa ?? p, f = pa && pb ? k : 1;
      out.set(p.id, {
        x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, z: from.z + (to.z - from.z) * f,
        yaw: lerpAngle(from.yaw, to.yaw, f), moving: to.moving, running: to.running, sneaking: to.sneaking,
      });
    }
    return out;
  }
}
