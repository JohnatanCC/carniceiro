/**
 * The path the Carniceiro has just covered on the ground: the snake tail lies along it. Pure data, no three.js.
 * A step too long to be crawling (a teleport, coming out of a locker, dropping from the ceiling) starts it afresh.
 */
export const RASTRO_LEN = 3.5, RASTRO_JUMP = 1.5;
/** a new point is kept every this many metres; a little more than RASTRO_LEN is remembered */
const STEP = 0.05, KEEP = RASTRO_LEN + 0.6;
interface P { x: number; y: number; z: number }

export class Rastro {
  /** oldest first; the last one is the head */
  private pts: P[] = [];
  /** metres travelled since the trail began (drives the S wave) */
  travelled = 0;
  get size() { return this.pts.length; }
  reset() { this.pts = []; this.travelled = 0; }

  /** Records where he is now. */
  push(x: number, y: number, z: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const n = this.pts.length, head = n ? this.pts[n - 1] : null;
    if (!head) { this.pts.push({ x, y, z }); return; }
    const d = Math.hypot(x - head.x, z - head.z);
    if (d > RASTRO_JUMP || Math.abs(y - head.y) > 1) { const t = this.travelled; this.reset(); this.travelled = t; this.pts.push({ x, y, z }); return; }
    this.travelled += d;
    const prev = n > 1 ? this.pts[n - 2] : null;
    // the head slides until it is a step away from the point before it, then a new point starts
    if (prev && Math.hypot(head.x - prev.x, head.z - prev.z) < STEP) { head.x = x; head.y = y; head.z = z; }
    else if (d > 1e-6) this.pts.push({ x, y, z });
    // forget what lies further back than the tail reaches
    let len = 0;
    for (let i = this.pts.length - 1; i > 0; i--) {
      len += Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z);
      if (len > KEEP) { this.pts.splice(0, i - 1); break; }
    }
  }

  /** The point `d` metres back along the path (0 = the head), clamped to the oldest point. */
  at<T extends P>(d: number, out: T): T {
    const n = this.pts.length;
    if (!n) { out.x = 0; out.y = 0; out.z = 0; return out; }
    let left = Math.max(0, d);
    for (let i = n - 1; i > 0; i--) {
      const a = this.pts[i], b = this.pts[i - 1], seg = Math.hypot(a.x - b.x, a.z - b.z);
      if (left <= seg && seg > 0) { const k = left / seg; out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k; return out; }
      left -= seg;
    }
    const o = this.pts[left <= 0 ? n - 1 : 0];
    out.x = o.x; out.y = o.y; out.z = o.z; return out;
  }
}
