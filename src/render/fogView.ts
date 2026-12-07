import * as THREE from 'three';
import { GameMap, H, W, isOpen, levelOf } from '../sim/map';
import type { LightFn } from './builder';
import type { Textures } from './textures';

/** how many banks drift at head height, how many lie along the floor */
export const NEVOA_ALTA = 44, NEVOA_CHAO = 18;
interface Bank { sp: THREE.Sprite; base: number; vx: number; vz: number; life: number; low: boolean; phase: number; y0: number }

/**
 * Slow drifting fog around the player: banks at head height and a thinner mist lying along the floor, each slowly
 * thickening and thinning; brighter where lamps or the flashlight reach them.
 */
export class FogView {
  group = new THREE.Group();
  private s: Bank[] = [];
  private t = 0;
  constructor(private map: GameMap, private light: LightFn, tex: Textures) {
    for (let i = 0; i < NEVOA_ALTA + NEVOA_CHAO; i++) {
      const low = i >= NEVOA_ALTA;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.fog, color: low ? 0x8d969f : 0xa9b2bb, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false; this.group.add(sp); this.s.push({ sp, base: 0, vx: 0, vz: 0, life: 0, low, phase: Math.random() * 6.283, y0: 0 });
    }
  }
  private respawn(f: Bank, px: number, py: number, pz: number) {
    const lvl = levelOf(py);
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * 6.283, r = (f.low ? 1.5 : 3) + Math.random() * 10, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      if (!isOpen(this.map, lvl, Math.floor(x), Math.floor(z))) continue;
      const y = lvl * H + (f.low ? 0.12 + Math.random() * 0.3 : 0.4 + Math.random() * 1.8), L = this.light(x, y, z, 0, 1, 0), yard = this.map.cells[1][Math.floor(x) + Math.floor(z) * W] === 2;
      f.sp.position.set(x, y, z); f.y0 = y;
      f.sp.scale.setScalar(f.low ? 4 + Math.random() * 3 : (yard ? 5 : 3) + Math.random() * 3);
      f.base = Math.min(0.5, 0.05 + (L[0] + L[1] + L[2]) * 0.22) * (yard ? 1.6 : 1) * (f.low ? 0.75 : 1);
      const v = f.low ? 0.12 : 0.25; f.vx = (Math.random() - 0.5) * v; f.vz = (Math.random() - 0.5) * v; f.life = 0; f.sp.visible = true;
      return;
    }
    f.sp.visible = false;
  }
  update(dt: number, cam: THREE.Camera, py: number, flashlight: boolean, fwd: THREE.Vector3) {
    const px = cam.position.x, pz = cam.position.z;
    this.t += dt;
    for (const f of this.s) {
      const dx = f.sp.position.x - px, dz = f.sp.position.z - pz, d = Math.hypot(dx, dz);
      if (!f.sp.visible || d > 14 || Math.abs(f.y0 - (levelOf(py) * H + 1)) > 3 || f.life > 30) { this.respawn(f, px, py, pz); continue; }
      f.life += dt; f.sp.position.x += f.vx * dt; f.sp.position.z += f.vz * dt;
      // the banks rise and sink a little as they breathe; the floor mist stays down
      const breath = Math.sin(this.t * 0.45 + f.phase);
      f.sp.position.y = f.y0 + (f.low ? 0.03 : 0.12) * breath;
      let o = f.base * (0.75 + 0.25 * breath);
      if (flashlight && d > 0.5) { const dot = (dx * fwd.x + dz * fwd.z) / d; if (dot > 0.8) o += ((dot - 0.8) / 0.2) * (f.low ? 0.25 : 0.35) * Math.max(0, 1 - d / 12); }
      // the floor mist reaches nearer the eye: it is under it
      const near = Math.min(1, Math.max(0, (d - (f.low ? 0.4 : 1.2)) / 2)), fade = Math.min(1, f.life / 2) * Math.min(1, (30 - f.life) / 2);
      (f.sp.material as THREE.SpriteMaterial).opacity = o * near * fade;
    }
  }
}
