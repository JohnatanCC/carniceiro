import type { GameMap } from '../sim/map';
import type { Body } from '../sim/body';
import type { Input } from '../sim/game';
import { stepPlayer, type SnapPlayer, type Mods } from '../sim/match';

/**
 * The guest's own body, moved at once by its own inputs (no wait for the host). When the host's word on that body
 * arrives, the body goes back to it and replays the inputs the host had not applied yet.
 */
export class Predictor {
  private pending: { seq: number; i: Input }[] = [];
  private acked = -1;
  /** how the host says this body moves now (speed, frozen, lunge) */
  mods: Mods;
  constructor(private map: GameMap, public body: Body, mods: Mods = { speedMul: 1, frozen: false, side: 'sonhador' }) { this.mods = { ...mods }; }
  input(seq: number, i: Input): void {
    this.pending.push({ seq, i });
    stepPlayer(this.map, this.body, i, this.mods);
  }
  reconcile(s: SnapPlayer): void {
    if (s.ack <= this.acked) return;
    this.acked = s.ack;
    const b = this.body;
    b.x = s.x; b.y = s.y; b.z = s.z; b.yaw = s.yaw; b.moving = s.moving; b.running = s.running; b.sneaking = s.sneaking;
    b.vault = s.vault && { ...s.vault };
    if (s.speedMul !== undefined) this.mods = { side: s.side, speedMul: s.speedMul, frozen: s.frozen, forward: s.forward, vaultMul: s.vaultMul ?? 1 };
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    for (const p of this.pending) stepPlayer(this.map, b, p.i, this.mods);
  }
}
