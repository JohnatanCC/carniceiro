import * as THREE from 'three';
import { GameMap, H, W, isOpen, levelOf } from '../sim/map';
import type { LightFn } from './builder';
import type { Textures } from './textures';

/** Slow drifting fog banks around the player; brighter where lamps or the flashlight reach them. */
export class FogView {
  group = new THREE.Group();
  private s: { sp: THREE.Sprite; base: number; vx: number; vz: number; life: number }[] = [];
  constructor(private map: GameMap, private light: LightFn, tex: Textures) {
    for (let i = 0; i < 44; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.fog, color: 0xa9b2bb, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false; this.group.add(sp); this.s.push({ sp, base: 0, vx: 0, vz: 0, life: 0 });
    }
  }
  private respawn(f: (typeof this.s)[number], px: number, py: number, pz: number) {
    const lvl = levelOf(py);
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * 6.283, r = 3 + Math.random() * 10, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      if (!isOpen(this.map, lvl, Math.floor(x), Math.floor(z))) continue;
      const y = lvl * H + 0.4 + Math.random() * 1.8, L = this.light(x, y, z, 0, 1, 0), yard = this.map.cells[1][Math.floor(x) + Math.floor(z) * W] === 2;
      f.sp.position.set(x, y, z); f.sp.scale.setScalar((yard ? 5 : 3) + Math.random() * 3);
      f.base = Math.min(0.5, 0.05 + (L[0] + L[1] + L[2]) * 0.22) * (yard ? 1.6 : 1); f.vx = (Math.random() - 0.5) * 0.25; f.vz = (Math.random() - 0.5) * 0.25; f.life = 0; f.sp.visible = true;
      return;
    }
    f.sp.visible = false;
  }
  update(dt: number, cam: THREE.Camera, py: number, flashlight: boolean, fwd: THREE.Vector3) {
    const px = cam.position.x, pz = cam.position.z;
    for (const f of this.s) {
      const dx = f.sp.position.x - px, dz = f.sp.position.z - pz, d = Math.hypot(dx, dz);
      if (!f.sp.visible || d > 14 || Math.abs(f.sp.position.y - py) > 3 || f.life > 30) { this.respawn(f, px, py, pz); continue; }
      f.life += dt; f.sp.position.x += f.vx * dt; f.sp.position.z += f.vz * dt;
      let o = f.base;
      if (flashlight && d > 0.5) { const dot = (dx * fwd.x + dz * fwd.z) / d; if (dot > 0.8) o += ((dot - 0.8) / 0.2) * 0.35 * Math.max(0, 1 - d / 12); }
      const near = Math.min(1, Math.max(0, (d - 1.2) / 2)), fade = Math.min(1, f.life / 2) * Math.min(1, (30 - f.life) / 2);
      (f.sp.material as THREE.SpriteMaterial).opacity = o * near * fade;
    }
  }
}
