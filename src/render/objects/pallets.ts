import * as THREE from 'three';
import { H, idx, FLOOR, SOLID, B_RUBBLE, B_TALL, B_LOCKER } from '../../sim/map';
import type { GameEvent } from '../../sim/game';
import type { LightFn } from '../builder';
import { Parts } from './parts';
import { palletGeo, crateGeo, splinterGeo, plankPieceGeo, fogQuadGeo } from './models';
import { palletFallAngle, breakingPallet, PALLET_REST, PALLET_FALL, type GameLike } from './anim';

const LEAN = -0.07, STAND_OFFSET = 0.17, PIECES = 6, SPLINTERS = 40, HIT_EVERY = 0.55, DUST = 16, DUST_LIFE = 1.2;
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; life: number; rest: boolean; shown?: boolean; floor?: number; wx?: number; wz?: number; tx?: number; tz?: number }
interface PalletState {
  dir: [number, number]; side: [number, number]; yaw: number; c0: [number, number]; y: number;
  fallT: number; falling: boolean; shake: number; hitT: number; broken: boolean; pieces: Body[]; support: boolean;
  rect: [number, number, number, number]; drawn: string;
}

/** Barricades: stand leaning on the wall, tip over onto a support, shake while smashed, burst into planks. */
export class PalletsView {
  readonly parts: { boards: Parts; crates: Parts; pieces: Parts; splinters: Parts; dust: Parts };
  private dust: Body[] = [];
  private st: PalletState[] = [];
  private chips: Body[] = [];
  private t = 0;

  constructor(private g: GameLike, light: LightFn, mats: { wood: THREE.Material; dark: THREE.Material; dust?: THREE.Material }, private rnd: () => number = Math.random) {
    const n = g.map.pallets.length;
    this.parts = { boards: new Parts(palletGeo(), mats.wood, n), crates: new Parts(crateGeo(), mats.dark, n), pieces: new Parts(plankPieceGeo(), mats.wood, n * PIECES), splinters: new Parts(splinterGeo(), mats.wood, SPLINTERS), dust: new Parts(fogQuadGeo(), mats.dust ?? mats.wood, DUST) };
    for (let i = 0; i < DUST; i++) this.dust.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, life: 0, rest: false });
    for (const p of g.map.pallets) {
      // something firm to lean on: a wall, rubble, a pillar or shelf, a locker (a desk or table is too low)
      const firm = (x: number, z: number) => { const i = idx(x, z), c = g.map.cells[p.level][i], k = g.map.block[p.level][i]; return c === SOLID || (c === FLOOR && (k === B_RUBBLE || k === B_TALL || k === B_LOCKER)); };
      let [a, b] = [p.cells[0], p.cells[p.cells.length - 1]];
      const ux = Math.sign(b[0] - a[0]), uz = Math.sign(b[1] - a[1]);
      if (!firm(a[0] - ux, a[1] - uz) && firm(b[0] + ux, b[1] + uz)) [a, b] = [b, a]; // stand against the firm end, fall away from it
      const dx = Math.sign(b[0] - a[0]), dz = Math.sign(b[1] - a[1]);
      const y = p.level * H, c0: [number, number] = [a[0] + 0.5, a[1] + 0.5];
      const support = !firm(b[0] + dx, b[1] + dz); // the crate holds the tip when nothing firm is there
      const xs = p.cells.map((c) => c[0]), zs = p.cells.map((c) => c[1]);
      this.st.push({ dir: [dx, dz], side: [dz, -dx], yaw: Math.atan2(dx, dz), c0, y, fallT: 0, falling: false, shake: 0, hitT: HIT_EVERY, broken: false, pieces: [], support, drawn: '', rect: [Math.min(...xs), Math.min(...zs), Math.max(...xs) + 1, Math.max(...zs) + 1] });
      const L = light(c0[0] + dx * 0.5, y + 1, c0[1] + dz * 0.5, 0, 1, 0);
      this.parts.boards.light(p.id, L); this.parts.crates.light(p.id, L);
      for (let k = 0; k < PIECES; k++) this.parts.pieces.light(p.id * PIECES + k, L);
    }
    for (let i = 0; i < SPLINTERS; i++) { this.chips.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, life: 0, rest: false }); this.parts.splinters.light(i, [0.25, 0.22, 0.2]); }
  }

  onEvent(e: GameEvent) {
    if (e.id === undefined) return;
    const s = this.st[e.id]; if (!s) return;
    if (e.type === 'palletDrop') { s.falling = true; s.fallT = 0; }
    if (e.type === 'palletBreak') this.burst(e.id);
  }
  poseOf(id: number) { const s = this.st[id]; return { angle: this.angle(s, this.g.map.pallets[id].state), shake: s.shake, broken: s.broken }; }

  private angle(s: PalletState, state: string): number {
    if (state === 'up') return LEAN;
    return s.falling ? palletFallAngle(s.fallT) : PALLET_REST;
  }
  /** Pivot on the floor at the wall-side edge of the first cell; slides to the very edge as it falls. */
  private boardMatrix(s: PalletState, ang: number, out: THREE.Matrix4) {
    const k = ang <= 0 ? 0 : Math.min(1, ang / PALLET_REST), off = STAND_OFFSET * (1 - k);
    const px = s.c0[0] - s.dir[0] * (0.5 - off), pz = s.c0[1] - s.dir[1] * (0.5 - off);
    out.makeRotationY(s.yaw).multiply(_r.makeRotationX(ang)).setPosition(px, s.y + 0.03, pz);
  }
  private burst(id: number) {
    const s = this.st[id]; if (s.broken) return;
    s.broken = true; s.falling = false; s.pieces = [];
    for (let k = 0; k < PIECES; k++) {
      const along = 0.3 + 1.4 * this.rnd(), across = (this.rnd() - 0.5) * 0.6;
      const x = s.c0[0] - s.dir[0] * 0.5 + s.dir[0] * along + s.side[0] * across, z = s.c0[1] - s.dir[1] * 0.5 + s.dir[1] * along + s.side[1] * across;
      const y = s.y + 0.3 + 0.7 * this.rnd(), vy = 2 + 1.5 * this.rnd(), [x0, z0, x1, z1] = s.rect, m = 0.32;
      const tx = x0 + m + (x1 - x0 - 2 * m) * this.rnd(), tz = z0 + m + (z1 - z0 - 2 * m) * this.rnd();
      const T = (vy + Math.sqrt(vy * vy + 2 * 9.8 * (y - s.y))) / 9.8; // flight time to the floor
      const rx = this.rnd() * 6, rz = this.rnd() * 6;
      s.pieces.push({ x, y, z, vx: (tx - x) / T, vy, vz: (tz - z) / T, rx, ry: this.rnd() * 6, rz, wx: (2 * Math.PI - rx) / T, wz: (2 * Math.PI - rz) / T, tx, tz, sx: 1, sy: 1, sz: 1, life: 1, rest: false });
    }
    for (let k = 0; k < 8; k++) this.chip(s);
  }
  private settle(s: PalletState) { // broken with no animation (state already broken): pieces lie flat
    if (s.broken && s.pieces.length) return;
    this.burst(this.st.indexOf(s));
    for (const b of s.pieces) this.land(s, b);
  }
  private land(s: PalletState, b: Body) {
    b.rest = true; b.vx = b.vy = b.vz = 0; b.rx = 0; b.rz = 0; b.y = s.y;
    const [x0, z0, x1, z1] = s.rect, m = 0.32;
    b.x = Math.min(x1 - m, Math.max(x0 + m, b.tx ?? b.x)); b.z = Math.min(z1 - m, Math.max(z0 + m, b.tz ?? b.z));
  }
  private chip(s: PalletState) {
    const c = this.chips.find((b) => b.life <= 0); if (!c) return;
    const along = 0.3 + 1.5 * this.rnd();
    Object.assign(c, { x: s.c0[0] - s.dir[0] * 0.5 + s.dir[0] * along, y: s.y + 0.4 + 0.6 * this.rnd(), z: s.c0[1] - s.dir[1] * 0.5 + s.dir[1] * along, vx: (this.rnd() - 0.5) * 2.5, vy: 1 + 2 * this.rnd(), vz: (this.rnd() - 0.5) * 2.5, rx: this.rnd() * 6, ry: this.rnd() * 6, rz: this.rnd() * 6, life: 0.8, rest: false, floor: s.y });
  }

  private puff(s: PalletState) {
    for (let k = 0; k < 8; k++) {
      const d = this.dust.find((b) => b.life <= 0); if (!d) return;
      const along = 0.2 + 1.8 * (k / 7), across = (this.rnd() - 0.5) * 0.8;
      Object.assign(d, { x: s.c0[0] - s.dir[0] * 0.5 + s.dir[0] * along + s.side[0] * across, y: s.y + 0.05, z: s.c0[1] - s.dir[1] * 0.5 + s.dir[1] * along + s.side[1] * across, vx: s.side[0] * across * 1.2, vy: 0.25 + 0.2 * this.rnd(), vz: s.side[1] * across * 1.2, life: DUST_LIFE * (0.8 + 0.2 * this.rnd()) });
    }
  }

  update(dt: number, cam?: THREE.Camera) {
    this.t += dt;
    const breaking = breakingPallet(this.g);
    this.g.map.pallets.forEach((p, i) => {
      const s = this.st[i];
      if (p.state === 'up' && (s.broken || s.falling)) { s.broken = false; s.pieces = []; s.falling = false; }
      if (p.state === 'broken') this.settle(s);
      if (s.falling) { const was = s.fallT; s.fallT += dt; if (was < PALLET_FALL && s.fallT >= PALLET_FALL) this.puff(s); if (s.fallT > 0.5) s.falling = false; }
      // smashing: a hit every HIT_EVERY seconds
      if (breaking === p.id) { s.hitT += dt; if (s.hitT >= HIT_EVERY) { s.hitT = 0; s.shake = 1; const n = 2 + (this.rnd() < 0.5 ? 1 : 0); for (let k = 0; k < n; k++) this.chip(s); } }
      else s.hitT = HIT_EVERY; // the first blow lands at once
      s.shake = Math.max(0, s.shake - dt * 3);
      // nothing moving and nothing changed: keep the stored matrices
      const key = `${p.state}|${s.broken}`, flying = s.pieces.some((b) => !b.rest);
      if (!s.falling && s.shake === 0 && !flying && s.drawn === key) return;
      s.drawn = s.falling || s.shake > 0 || flying ? '' : key;

      if (s.broken) { this.parts.boards.hide(i); this.parts.crates.hide(i); }
      else {
        const ang = this.angle(s, p.state) + Math.sin(this.t * 55) * 0.04 * s.shake;
        this.boardMatrix(s, ang, _m); this.parts.boards.set(i, _m);
        if (p.state === 'down' && s.support) {
          const cx = s.c0[0] + s.dir[0] * 1.32, cz = s.c0[1] + s.dir[1] * 1.32;
          this.parts.crates.set(i, _m.makeRotationY(s.yaw).setPosition(cx, s.y, cz));
        } else this.parts.crates.hide(i);
      }
      for (let k = 0; k < PIECES; k++) {
        const b = s.pieces[k], slot = i * PIECES + k;
        if (!b) { this.parts.pieces.hide(slot); continue; }
        if (!b.rest) {
          b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += (b.wx ?? 7) * dt; b.rz += (b.wz ?? 5) * dt;
          if (b.y <= s.y && b.vy < 0) this.land(s, b);
        }
        _e.set(b.rx, b.ry, b.rz); _q.setFromEuler(_e);
        this.parts.pieces.set(slot, _m.compose(_p.set(b.x, b.y, b.z), _q, _s));
      }
    });
    this.chips.forEach((c, i) => {
      if (c.life <= 0) { if (c.shown) { this.parts.splinters.hide(i); c.shown = false; } return; }
      c.life -= dt; c.shown = true;
      const floor = c.floor ?? 0;
      c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y = Math.max(floor, c.y + c.vy * dt); c.z += c.vz * dt;
      if (c.y <= floor) { c.vy = 0; c.vx = 0; c.vz = 0; } else { c.rx += 9 * dt; c.rz += 6 * dt; } // lands and stays
      _e.set(c.rx, c.ry, c.rz); _q.setFromEuler(_e);
      if (c.life <= 0) this.parts.splinters.hide(i); else this.parts.splinters.set(i, _m.compose(_p.set(c.x, c.y, c.z), _q, _s));
    });
    if (cam) _q.copy(cam.quaternion); else _q.identity();
    this.dust.forEach((d, i) => {
      if (d.life <= 0) { if (d.shown) { this.parts.dust.hide(i); d.shown = false; } return; }
      d.life -= dt; d.shown = true; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.vx *= 1 - 2 * dt; d.vz *= 1 - 2 * dt;
      const k = Math.max(0, d.life / DUST_LIFE), sc = (0.35 + (1 - k) * 1.1) * Math.min(1, k * 2.5);
      if (d.life <= 0 || sc < 0.01) { d.life = 0; this.parts.dust.hide(i); } else this.parts.dust.set(i, _m.compose(_p.set(d.x, d.y - sc * 0.5, d.z), _q, _s.set(sc, sc, sc)));
    });
    _s.set(1, 1, 1);
    for (const p of Object.values(this.parts)) p.flush();
  }
  dispose() { for (const p of Object.values(this.parts)) p.dispose(); }
}
