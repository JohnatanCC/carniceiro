import * as THREE from 'three';
import { H } from '../../sim/map';
import type { GameEvent } from '../../sim/game';
import type { LightFn } from '../builder';
import { Parts } from './parts';
import { lockerBodyGeo, lockerDoorGeo, padlockGeo, fogQuadGeo } from './models';
import { DoorSpring, type GameLike } from './anim';

const FOG = 12, LOCK_FALL = 0.4, LOCK_GONE = 2;
const _m = new THREE.Matrix4(), _d = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

interface LockerState {
  x: number; y: number; z: number; rot: number; tilt: number; dent: [number, number];
  spring: DoorSpring; shake: number; shakeDur: number; amp: number; struggle: number;
  lockFall: number; lockY: number; lockVy: number; lockSpin: number; idle: boolean; wasLocked: boolean;
}

/** The Carniceiro's lockers: shell, hinged door, padlock and the fog seeping through the gaps. */
export class LockersView {
  readonly parts: { body: Parts; door: Parts; lock: Parts; fog: Parts };
  private st: LockerState[] = [];
  private t = 0;
  private fogFade = 0;

  constructor(private g: GameLike, light: LightFn, mats: { metal: THREE.Material; lock: THREE.Material; fog: THREE.Material }, rnd: () => number = Math.random) {
    const n = g.map.lockers.length;
    this.parts = { body: new Parts(lockerBodyGeo(), mats.metal, n), door: new Parts(lockerDoorGeo(), mats.metal, n), lock: new Parts(padlockGeo(), mats.lock, n), fog: new Parts(fogQuadGeo(), mats.fog, FOG) };
    for (const l of g.map.lockers) {
      const x = l.cx + 0.5, z = l.cz + 0.5, y = l.level * H;
      const L = light(x + l.dx * 0.6, y + 1.2, z + l.dz * 0.6, l.dx, 0, l.dz);
      this.parts.body.light(l.id, L); this.parts.door.light(l.id, L); this.parts.lock.light(l.id, L);
      this.st.push({ x, y, z, rot: Math.atan2(l.dx, l.dz) + (rnd() - 0.5) * 0.04, tilt: (rnd() - 0.5) * 0.012, dent: [1 - rnd() * 0.03, 1 - rnd() * 0.03], spring: new DoorSpring(), shake: 0, shakeDur: 1, amp: 0, struggle: 0, lockFall: -1, lockY: 0, lockVy: 0, lockSpin: 0, idle: false, wasLocked: false });
    }
    for (let i = 0; i < FOG; i++) this.parts.fog.light(i, [0.5, 0.5, 0.5]);
  }

  onEvent(e: GameEvent) {
    if (e.id === undefined) return;
    const s = this.st[e.id]; if (!s) return;
    switch (e.type) {
      case 'lockerShake': s.shake = s.shakeDur = 0.9; s.amp = 0.05; break;
      case 'lockStruggle': s.shake = s.shakeDur = 3; s.amp = 0.09; s.struggle = 3; break;
      case 'lockerBurst': s.shake = s.shakeDur = 0.5; s.amp = 0.16; s.struggle = 0; s.spring.kick(1.9); break;
      case 'lockBreak': s.lockFall = 0; s.lockY = 0; s.lockVy = 0.6; s.lockSpin = 0; break;
      default: return;
    }
    s.idle = false;
  }
  doorAngle(id: number): number { const s = this.st[id]; return s.spring.angle + this.rattle(s); }
  lockVisible(id: number): boolean { const s = this.st[id]; return this.g.map.lockers[id].locked || (s.lockFall >= 0 && s.lockFall < LOCK_FALL + LOCK_GONE); }

  private env(s: LockerState) { return s.shake > 0 ? Math.min(1, s.shake * 3, (s.shakeDur - s.shake) * 20 + 0.3) : 0; }
  private rattle(s: LockerState): number {
    const e = this.env(s); if (e <= 0) return 0;
    const peak = s.struggle > 0 ? 0.2 : 0.12;
    return Math.abs(Math.sin(this.t * (s.struggle > 0 ? 9 : 23))) * peak * e;
  }

  update(dt: number, cam?: THREE.Camera) {
    this.t += dt;
    this.st.forEach((s, i) => {
      const locked = this.g.map.lockers[i].locked;
      if (locked && s.lockFall >= 0) { s.lockFall = -1; s.idle = false; } // a fresh padlock replaces the falling one
      const animating = s.shake > 0 || s.struggle > 0 || s.spring.angle > 1e-4 || s.spring.vel !== 0 || s.lockFall >= 0;
      if (s.idle && !animating && locked === s.wasLocked) return; // nothing moves: keep the stored matrices
      s.spring.step(dt);
      if (Math.abs(s.spring.vel) < 1e-3 && s.spring.angle < 1e-3) { s.spring.angle = 0; s.spring.vel = 0; }
      s.shake = Math.max(0, s.shake - dt); s.struggle = Math.max(0, s.struggle - dt);
      const e = this.env(s), a = s.amp * e;
      // shell: shakes in place
      _e.set(Math.sin(this.t * 53) * a * 0.6 + s.tilt, s.rot, Math.sin(this.t * 71) * a, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_p.set(s.x, s.y + Math.abs(Math.sin(this.t * 40)) * a * 0.3, s.z), _q, _s.set(1, 1, 1));
      this.parts.body.set(i, _m);
      // door: hinge on the left front edge, swings out toward the front
      const ang = s.spring.angle + this.rattle(s), bulge = s.struggle > 0 ? 1 + 0.15 * Math.abs(Math.sin(this.t * 9)) * e : 1;
      _d.copy(_m).multiply(_r.makeTranslation(-0.45, 0, 0.43)).multiply(_r.makeRotationY(-ang)).multiply(_r.makeScale(s.dent[0], s.dent[1], bulge));
      this.parts.door.set(i, _d);
      // padlock: on the hasp while locked, jumping in a struggle; falls to the floor when broken
      if (s.lockFall >= 0) {
        s.lockFall += dt;
        if (s.lockFall < LOCK_FALL + LOCK_GONE) {
          s.lockVy -= 9.8 * dt; s.lockY = Math.max(-0.89, s.lockY + s.lockVy * dt); s.lockSpin += dt * 9;
          if (s.lockY <= -0.89) { const flat = Math.round(s.lockSpin / Math.PI) * Math.PI; s.lockSpin += (flat - s.lockSpin) * Math.min(1, dt * 12); s.lockSpin -= dt * 9; } // on the floor: settles flat
          // spins about its own centre (0.06 up), so lying upside down it still rests on the floor
          _d.copy(_m).multiply(_r.makeTranslation(0.35, 0.9 + s.lockY + 0.064, 0.5 + Math.min(0.3, s.lockFall * 0.5))).multiply(_r.makeRotationZ(s.lockSpin)).multiply(_r.makeTranslation(0, -0.064, 0));
          this.parts.lock.set(i, _d);
        } else { s.lockFall = -1; this.parts.lock.hide(i); }
      } else if (locked) {
        const jump = s.struggle > 0 ? Math.abs(Math.sin(this.t * 9)) * 0.05 * e : 0;
        _d.copy(_m).multiply(_r.makeTranslation(-0.45, 0, 0.43)).multiply(_r.makeRotationY(-ang)).multiply(_r.makeTranslation(0.8, 0.9 + jump, 0.04)); // hangs on the door's hasp
        this.parts.lock.set(i, _d);
      } else this.parts.lock.hide(i);
      s.idle = !(s.shake > 0 || s.struggle > 0 || s.spring.angle > 0 || s.lockFall >= 0); s.wasLocked = locked;
    });
    this.updateFog(dt, cam);
    for (const p of Object.values(this.parts)) p.flush();
  }

  private updateFog(dt: number, cam?: THREE.Camera) {
    const mo = this.g.monster, on = mo.fog && mo.lockerId >= 0, l = on ? this.g.map.lockers[mo.lockerId] : null;
    this.fogFade = on ? Math.min(1, this.fogFade + dt * 0.8) : Math.max(0, this.fogFade - dt * 1.5);
    if (l) this.fogAt = l;
    const src = this.fogAt;
    if (this.fogFade <= 0.01 || !src) { for (let i = 0; i < FOG; i++) this.parts.fog.hide(i); return; }
    if (cam) _q.copy(cam.quaternion); else _q.identity();
    for (let i = 0; i < FOG; i++) {
      const ph = (this.t * 0.35 + i / FOG) % 1, side = ((i % 4) - 1.5) * 0.25, gap = i % 2 ? 1.95 : 0.12; // top and bottom gaps of the door
      const out = 0.45 + ph * 0.9, fx = src.cx + 0.5 + src.dx * out + src.dz * side, fz = src.cz + 0.5 + src.dz * out + src.dx * side;
      const fy = src.level * H + gap + (i % 2 ? ph * 0.4 : ph * 0.6) - 0.25;
      const sc = (0.5 + ph * 1.1) * this.fogFade * Math.min(1, (1 - ph) * 4);
      this.parts.fog.set(i, _m.compose(_p.set(fx, fy, fz), _q, _s.set(sc, sc, sc)));
    }
  }
  private fogAt: { cx: number; cz: number; dx: number; dz: number; level: number } | null = null;

  dispose() { for (const p of Object.values(this.parts)) p.dispose(); }
}
