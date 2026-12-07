import { smoothNoise, springTo, wrapAngle, type Spring } from './anim';

/**
 * First-person camera motion: head bob tied to the real steps, sway and lean, breathing that gets heavier after
 * running, smooth-noise shake (trauma), recoil and hit kicks, FOV that opens up when running and closes in with
 * fear, the fall when the player dies, the Carniceiro's kill and the pull of A Mão. Pure numbers: scene.tsx applies them to the camera.
 */
export const BASE_FOV = 72;
const EYE = 1.62, EYE_SNEAK = 1.15, EYE_DEAD = 0.28, HELD_DROP = 0.35;
/** the Carniceiro's kill: when the dreamer is knocked down (s), the eye height on the floor, how far back they land (m) */
const KILL_FALL = 0.9, EYE_KILL = 0.25, KILL_BACK = 0.45;
/** the Zelador's kill: how high his blade lifts the dreamer (m) */
const HANG_UP = 0.7;

export interface CamInput {
  x: number; y: number; z: number; yaw: number; pitch: number;
  moving: boolean; running: boolean; sneaking: boolean;
  /** vault progress 0..1, null when not vaulting */
  vault: number | null;
  held: boolean; dead: boolean; hp: number; maxHp: number;
  /** 0..1, how close the Carniceiro is */
  tension: number;
}
/** World position of the eye; pitch/yaw are added to the mouse look, roll is absolute; fov in degrees. */
export interface CamOut { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; fov: number }

const sp = (x = 0): Spring => ({ x, v: 0 });
const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));

export class CameraRig {
  private init = false;
  private lx = 0; private lz = 0; private lyaw = 0; private lvault: number | null = null;
  private phase = 0; private breath = 0; private t = 0;
  private amp = sp(); private sway = sp(); private eye = sp(EYE); private lean = sp(); private look = sp(); private fov = sp(BASE_FOV);
  private kPitch = sp(); private kYaw = sp(); private kRoll = sp(); private kFov = sp(); private dip = sp();
  private trauma = 0; private exertion = 0; private deadSide = 1;
  private killT: number | null = null; private face = { x: 0, y: 0, z: 0 }; private aimYaw = sp(); private aimPitch = sp(); private back = sp(); private bx = 0; private bz = -1; private joltSide = 1;
  /** the Zelador's kill: 0 standing … 1 lifted on the blade (null: not his) */
  private hang: number | null = null;

  /**
   * The Carniceiro's kill, `t` seconds in (call every frame while dead): the view is held on `face` (world) and
   * trembles while he screams, then the dreamer falls on their back and lies there looking up at him.
   */
  kill(t: number, face: { x: number; y: number; z: number }) { this.hang = null; this.killT = t; this.face.x = face.x; this.face.y = face.y; this.face.z = face.z; }
  /**
   * The Zelador's kill, `t` seconds in (call every frame while dead): the dreamer stays on their feet, eyes held on
   * `face`, and is then raised on the blade (`lift` 0..1), head hanging, looking down at him.
   */
  impale(t: number, face: { x: number; y: number; z: number }, lift: number) { this.kill(t, face); this.hang = Math.max(0, Math.min(1, lift)); }
  /** The kill scene is over (a dreamer in the match gets up again): the view is their own again. */
  endKill() { this.killT = null; this.hang = null; this.aimYaw = sp(); this.aimPitch = sp(); this.back = sp(); this.bx = 0; this.bz = -1; this.kPitch = sp(); this.kYaw = sp(); this.kRoll = sp(); this.kFov = sp(); this.trauma = 0; }
  /** A stab lands: the view jerks, one side then the other. */
  jolt() { this.joltSide = -this.joltSide; this.kPitch.v += 1.1; this.kRoll.v += 1.6 * this.joltSide; this.kFov.v -= 30; this.shake(0.3); }

  /** Adds shake (0..1); the shake felt is trauma², so small knocks stay subtle. */
  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  /** Shotgun kick: the view jumps up and settles. */
  recoil() { this.kPitch.v += 1.4; this.kRoll.v += 0.25; this.kFov.v += 18; this.shake(0.2); }
  /** A nightmare's own blow: the view lunges after the hands, dips into it and sweeps with it (`side` + : toward the left, the Zelador's blade). */
  golpe(side = 0) { this.kPitch.v -= 0.9; this.kYaw.v += 1.4 * side; this.kRoll.v -= 1.1 * side; this.kFov.v += 45; this.shake(0.12); }
  /** A nightmare's lunge starting: the view pushed ahead. */
  investida() { this.kFov.v += 30; this.kPitch.v -= 0.4; this.shake(0.08); }
  /** Hit by something at (fx, fz): the head is knocked away from it. */
  hit(fx: number, fz: number) {
    const dx = fx - this.lx, dz = fz - this.lz, yaw = this.lyaw;
    const side = Math.sign(dx * Math.cos(yaw) - dz * Math.sin(yaw)) || 1; // + = attacker on the right
    this.kRoll.v += 2.2 * side; this.kYaw.v += 1.1 * side; this.kPitch.v += 0.8; this.kFov.v -= 60;
    this.deadSide = side; this.shake(0.7);
  }

  update(dt: number, i: CamInput): CamOut {
    if (!this.init) { this.init = true; this.lx = i.x; this.lz = i.z; this.lyaw = i.yaw; this.eye.x = i.sneaking ? EYE_SNEAK : EYE; }
    if (dt > 0) this.step(dt, i);
    return this.output(i);
  }

  private step(dt: number, i: CamInput) {
    const moved = Math.hypot(i.x - this.lx, i.z - this.lz), vx = (i.x - this.lx) / dt, vz = (i.z - this.lz) / dt;
    const vr = vx * Math.cos(i.yaw) - vz * Math.sin(i.yaw); // speed to the right of the view
    const yawRate = wrapAngle(i.yaw - this.lyaw) / dt;
    const walking = i.moving && i.vault === null && !i.dead && !i.held;
    // one footfall per sim step length (the dips of |sin| are π apart)
    if (walking) this.phase += (moved / (i.running ? 1.05 : 0.8)) * Math.PI;
    springTo(this.amp, walking ? (i.running ? 0.05 : i.sneaking ? 0.02 : 0.032) : 0, dt, 40, 1);
    springTo(this.sway, walking ? (i.running ? 0.028 : i.sneaking ? 0.012 : 0.018) : 0, dt, 40, 1);
    // out of breath after running; hurt breathing is faster
    this.exertion = Math.max(0, Math.min(1, this.exertion + (walking && i.running ? dt / 6 : -dt / 8)));
    const hurt = 1 - i.hp / i.maxHp;
    this.breath += dt * 2 * Math.PI * (0.25 + this.exertion * 0.45 + hurt * 0.15 + i.tension * 0.15);
    // eye height: crouch, the pull of A Mão, the fall
    const kill = i.dead && this.killT !== null, hung = kill && this.hang !== null, fallen = kill && !hung && this.killT! >= KILL_FALL;
    const eye = hung ? EYE + HANG_UP * this.hang! : kill ? (fallen ? EYE_KILL : EYE) : i.dead ? EYE_DEAD : (i.sneaking ? EYE_SNEAK : EYE) - (i.held ? HELD_DROP : 0);
    if (i.dead) springTo(this.eye, eye, dt, 20, 0.6); else springTo(this.eye, eye, dt, 30, 1);
    // lean into sidesteps and turns; on death the head rolls onto its side
    const lean = hung ? 0.22 * this.hang! : kill ? 0 : i.dead ? this.deadSide * 1.35 : i.vault !== null ? 0 : clamp(-vr * 0.009, 0.05) + clamp(yawRate * 0.006, 0.04);
    if (i.dead) springTo(this.lean, lean, dt, 14, 0.55); else springTo(this.lean, lean, dt, 30, 1);
    springTo(this.look, i.held ? -0.3 : i.dead && !kill ? 0.15 : 0, dt, 25, 0.9);
    if (kill) {
      // hold the view on his face, wherever the mouse left it; on the floor that means looking up
      const dx = this.face.x - i.x, dy = this.face.y - (i.y + this.eye.x), dz = this.face.z - i.z, h = Math.hypot(dx, dz);
      if (h > 1e-3) { this.bx = dx / h; this.bz = dz / h; springTo(this.aimYaw, this.aimYaw.x + wrapAngle(Math.atan2(-dx, -dz) - i.yaw - this.aimYaw.x), dt, 90, 0.9); }
      springTo(this.aimPitch, clamp(Math.atan2(dy, h + this.back.x), 1.3) - i.pitch, dt, 90, 0.9);
      springTo(this.back, fallen ? KILL_BACK : 0, dt, 22, 0.7);
      if (hung) this.trauma = Math.max(this.trauma, this.hang! > 0 && this.hang! < 1 ? 0.4 : 0.2);   // held: a tremble, harder while being raised
      else if (!fallen) this.trauma = Math.max(this.trauma, 0.6);
    }
    springTo(this.fov, i.dead ? BASE_FOV - 8 : BASE_FOV + (walking && i.running ? 8 : 0) - i.tension * 6, dt, 8, 1);
    for (const k of [this.kPitch, this.kYaw, this.kRoll]) springTo(k, 0, dt, 120, 0.45);
    springTo(this.kFov, 0, dt, 90, 0.5);
    if (this.lvault !== null && i.vault === null) this.dip.v -= 0.9; // landing after a vault
    springTo(this.dip, 0, dt, 90, 0.5);
    this.trauma = Math.max(i.held ? 0.3 : 0, this.trauma - dt * 0.9);
    this.t += dt;
    this.lx = i.x; this.lz = i.z; this.lyaw = i.yaw; this.lvault = i.vault;
  }

  private output(i: CamInput): CamOut {
    const sh = this.trauma * this.trauma, n = (seed: number) => smoothNoise(this.t * 16, seed);
    const s = Math.sin(this.phase), bobY = this.amp.x * (Math.abs(s) - 0.6), side = this.sway.x * s;
    const e = this.exertion, by = (0.004 + e * 0.01) * Math.sin(this.breath), bp = (0.003 + e * 0.008) * Math.sin(this.breath - 0.6);
    const v = i.vault, lift = v !== null ? Math.sin(Math.PI * v) * 0.45 : 0, vp = v !== null ? -Math.sin(Math.PI * v) * 0.14 : 0;
    const rx = Math.cos(i.yaw), rz = -Math.sin(i.yaw);
    return {
      x: i.x + rx * side + sh * 0.05 * n(11) - this.bx * this.back.x,
      y: i.y + this.eye.x + bobY + by + lift + this.dip.x + sh * 0.04 * n(13),
      z: i.z + rz * side + sh * 0.05 * n(12) - this.bz * this.back.x,
      pitch: this.look.x + bp + vp + this.kPitch.x + sh * 0.07 * n(1) + this.aimPitch.x,
      yaw: this.kYaw.x + sh * 0.07 * n(2) + this.aimYaw.x,
      roll: this.lean.x - side * 0.5 + this.kRoll.x + sh * 0.06 * n(3),
      fov: this.fov.x + this.kFov.x,
    };
  }
}
