import * as THREE from 'three';
import { H } from '../sim/map';
import type { Game } from '../sim/game';
import { bakeConstant } from './builder';
import type { World } from './world';
import type { Textures } from './textures';

/** Lockers (shake, lock, fog) and barricades: the objects that change during play. */
export class Dynamic {
  group = new THREE.Group();
  private lockers: { g: THREE.Group; lock: THREE.Mesh; shake: number; amp: number; baseRot: number }[] = [];
  private pallets: { up: THREE.Mesh; down: THREE.Mesh }[] = [];
  private fog: THREE.Sprite[] = [];
  private t = 0;

  constructor(private game: Game, world: World, tex: Textures) {
    const map = game.map;
    const lockMat = new THREE.MeshLambertMaterial({ color: 0xc9a23a, emissive: 0x3a2c08 });
    for (const l of map.lockers) {
      const x = l.cx + 0.5, z = l.cz + 0.5, y = l.level * H, c = world.light(x + l.dx * 0.6, y + 1.2, z + l.dz * 0.6, l.dx, 0, l.dz);
      const g = new THREE.Group(); g.position.set(x, y, z); const rot = Math.atan2(l.dx, l.dz); g.rotation.y = rot;
      const body = new THREE.Mesh(bakeConstant(new THREE.BoxGeometry(0.94, 2.0, 0.86), c), world.mats.metal); body.position.set(0, 1.0, -0.05);
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.1), lockMat); lock.position.set(0.28, 1.05, 0.42); lock.visible = false;
      g.add(body, lock); this.group.add(g);
      this.lockers.push({ g, lock, shake: 0, amp: 0, baseRot: rot });
    }
    for (const p of map.pallets) {
      const y = p.level * H, n = p.cells.length, [ax, az] = p.cells[0], [bx, bz] = p.cells[n - 1];
      const mx = (ax + bx) / 2 + 0.5, mz = (az + bz) / 2 + 0.5, c = world.light(mx, y + 1, mz, 0, 1, 0);
      const down = new THREE.Mesh(bakeConstant(new THREE.BoxGeometry(p.alongX ? n : 0.3, 0.95, p.alongX ? 0.3 : n), c), world.mats.wood); down.position.set(mx, y + 0.48, mz);
      const up = new THREE.Mesh(bakeConstant(new THREE.BoxGeometry(p.alongX ? 0.22 : 0.95, 2.3, p.alongX ? 0.95 : 0.22), c), world.mats.wood);
      up.position.set(p.alongX ? ax + 0.13 : mx, y + 1.15, p.alongX ? mz : az + 0.13); up.rotation.set(p.alongX ? 0 : -0.07, 0, p.alongX ? 0.07 : 0);
      this.group.add(up, down); this.pallets.push({ up, down });
    }
    const sm = new THREE.SpriteMaterial({ map: tex.smoke, color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
    for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(sm.clone()); s.visible = false; this.group.add(s); this.fog.push(s); }
  }
  shake(id: number, dur: number, amp: number) { const l = this.lockers[id]; if (l) { l.shake = dur; l.amp = amp; } }
  update(dt: number) {
    this.t += dt;
    const map = this.game.map, mo = this.game.monster;
    this.lockers.forEach((l, i) => {
      l.lock.visible = map.lockers[i].locked;
      if (l.shake > 0) { l.shake -= dt; const a = l.amp * Math.min(1, l.shake * 3); l.g.rotation.z = Math.sin(this.t * 71) * a; l.g.rotation.x = Math.sin(this.t * 53) * a * 0.6; l.g.position.y = map.lockers[i].level * H + Math.abs(Math.sin(this.t * 40)) * a * 0.3; }
      else { l.g.rotation.z = 0; l.g.rotation.x = 0; l.g.position.y = map.lockers[i].level * H; }
    });
    this.pallets.forEach((p, i) => { const s = map.pallets[i].state; p.up.visible = s === 'up'; p.down.visible = s === 'down'; });
    const fogOn = mo.fog && mo.lockerId >= 0, l = fogOn ? map.lockers[mo.lockerId] : null;
    this.fog.forEach((s, i) => {
      const mat = s.material as THREE.SpriteMaterial;
      if (!l) { mat.opacity = Math.max(0, mat.opacity - dt * 1.5); s.visible = mat.opacity > 0.01; return; }
      s.visible = true; mat.opacity = Math.min(0.85, mat.opacity + dt * 0.8);
      const ph = (this.t * 0.35 + i / this.fog.length) % 1, side = ((i % 4) - 1.5) * 0.25;
      const fx = l.cx + 0.5 + l.dx * (0.45 + ph * 0.9), fz = l.cz + 0.5 + l.dz * (0.45 + ph * 0.9);
      s.position.set(fx + l.dz * side, l.level * H + 0.15 + ((i * 0.37) % 1) * 1.9 - ph * 0.5, fz + l.dx * side);
      s.scale.setScalar(0.5 + ph * 1.1);
    });
  }
}
