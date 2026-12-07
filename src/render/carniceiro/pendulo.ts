import { springTo, type Spring } from '../anim';
import type { V3 } from '../bbmodel';

/**
 * A strand of hair or a strip of cloth as a two-link pendulum. Each link is two angles (rad): about the local x
 * axis and about the local z axis, added to the bone's rest pose. A strand at rest runs along local −y; turning it
 * by (ax, az) points it along (sin az, −cos az·cos ax, −cos az·sin ax). The tip's angles are relative to the root link.
 */
export interface Pendulo { ax: Spring; az: Spring; bx: Spring; bz: Spring }
export const novoPendulo = (): Pendulo => ({ ax: { x: 0, v: 0 }, az: { x: 0, v: 0 }, bx: { x: 0, v: 0 }, bz: { x: 0, v: 0 } });
const MAX = 2.6, G = 9.8, MAX_DT = 1 / 20;
const ok = (v: V3) => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const limit = (s: Spring) => { if (!Number.isFinite(s.x) || !Number.isFinite(s.v)) { s.x = 0; s.v = 0; } else if (Math.abs(s.x) > MAX) { s.x = Math.sign(s.x) * MAX; s.v = 0; } };

/**
 * One step. `down` is world-down in the space of the strand's parent (unit: (0,-1,0) upright, (0,1,0) on the
 * ceiling); `accel` is the parent's acceleration in that space (m/s²). The strand settles hanging along `down`
 * and lags behind acceleration; `stiff` (default 1) below 1 makes it heavier and slower.
 */
export function stepPendulo(p: Pendulo, down: V3, accel: V3, dt: number, stiff = 1): void {
  if (!(dt > 0)) return;
  dt = Math.min(dt, MAX_DT);
  const d = ok(down) ? down : [0, -1, 0], a = ok(accel) ? accel : [0, 0, 0];
  // what the strand feels as "down": gravity, minus the push of its parent speeding up
  let ex = d[0] * G - Math.max(-40, Math.min(40, a[0])), ey = d[1] * G - Math.max(-40, Math.min(40, a[1])), ez = d[2] * G - Math.max(-40, Math.min(40, a[2]));
  const el = Math.hypot(ex, ey, ez);
  if (el < 1e-6) { ex = 0; ey = -1; ez = 0; } else { ex /= el; ey /= el; ez /= el; }
  const tz = Math.asin(Math.max(-1, Math.min(1, ex))), tx = Math.abs(ey) + Math.abs(ez) < 1e-6 ? 0 : Math.atan2(-ez, -ey);
  springTo(p.ax, Math.max(-MAX, Math.min(MAX, tx)), dt, 46 * stiff, 0.42); springTo(p.az, Math.max(-MAX, Math.min(MAX, tz)), dt, 46 * stiff, 0.42);
  limit(p.ax); limit(p.az);
  // the tip aims for the same hang, relative to where the root link is now, and is looser
  springTo(p.bx, Math.max(-MAX, Math.min(MAX, tx - p.ax.x)), dt, 24 * stiff, 0.32); springTo(p.bz, Math.max(-MAX, Math.min(MAX, tz - p.az.x)), dt, 24 * stiff, 0.32);
  limit(p.bx); limit(p.bz);
}
