import { FLOOR, idx, W, type GameMap } from './map';
import { canStand, type Body } from './body';

/** Tests only: a spot on the ground floor with 6 m of free floor straight ahead (yaw 0 looks toward -z). */
export function lane(m: GameMap): { x: number; z: number } {
  for (let cz = W - 2; cz > 7; cz--) for (let cx = 1; cx < W - 1; cx++) {
    if (m.cells[0][idx(cx, cz)] !== FLOOR) continue;
    const b: Body = { x: cx + 0.5, y: 0, z: cz + 0.5, yaw: 0, vault: null, moving: false, running: false, sneaking: false };
    let free = true;
    for (let d = 0; d <= 6 && free; d += 0.1) free = canStand(m, b, b.x, b.z - d);
    if (free) return { x: b.x, z: b.z };
  }
  throw new Error('no lane');
}
