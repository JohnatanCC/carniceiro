import * as THREE from 'three';
import { CEIL } from '../sim/map';
import type { Monster } from '../sim/monster';
import type { Textures } from './textures';

/** The Carniceiro: a column of black smoke with pale faces and limbs pushing out of it. */
export class MonsterView {
  group = new THREE.Group();
  private smoke: THREE.Sprite[] = []; private arms: THREE.Group[] = []; private faces: THREE.Group[] = []; private t = 0; private drop = 0;

  constructor(tex: Textures) {
    const dark = new THREE.MeshLambertMaterial({ color: 0x070606 });
    const flesh = new THREE.MeshLambertMaterial({ color: 0x8a7763, emissive: 0x100c08 });
    const pit = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const sph = new THREE.SphereGeometry(1, 12, 9);
    for (const [y, r] of [[0.5, 0.5], [1.0, 0.46], [1.45, 0.42], [1.85, 0.36], [2.15, 0.26]]) { const m = new THREE.Mesh(sph, dark); m.position.set(0, y, 0); m.scale.set(r, r * 1.1, r * 0.9); this.group.add(m); }
    const rough = new THREE.IcosahedronGeometry(1, 1);
    const skin = new THREE.MeshLambertMaterial({ color: 0x7f6c5a, emissive: 0x0d0906, flatShading: true });
    const face = (x: number, y: number, z: number, s: number, tilt: number) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(tilt * 0.4, x * 1.2, tilt);
      const head = new THREE.Mesh(rough, skin); head.scale.set(0.13 * s, 0.21 * s, 0.14 * s); g.add(head);
      const jaw = new THREE.Mesh(rough, skin); jaw.scale.set(0.09 * s, 0.1 * s, 0.09 * s); jaw.position.set(0.01 * s, -0.2 * s, 0.03 * s); g.add(jaw);
      const eyes: [number, number, number][] = [[-0.055, 0.05, 0.04], [0.06, 0.03, 0.028]];
      for (const [ex, ey, r] of eyes) { const e = new THREE.Mesh(sph, pit); e.scale.set(r * s, r * 1.3 * s, 0.03 * s); e.position.set(ex * s, ey * s, 0.118 * s); g.add(e); }
      const mouth = new THREE.Mesh(sph, pit); mouth.scale.set(0.045 * s, 0.11 * s, 0.035 * s); mouth.position.set(0.008 * s, -0.13 * s, 0.105 * s); mouth.rotation.z = 0.15; g.add(mouth);
      this.group.add(g); this.faces.push(g);
    };
    face(0, 2.2, 0.2, 1.15, 0); face(-0.3, 1.8, 0.28, 0.9, 0.5); face(0.28, 1.55, 0.3, 0.85, -0.6); face(-0.12, 1.25, 0.38, 0.7, 0.9);
    const limb = (x: number, y: number, z: number, len: number, rx: number, rz: number, claws: boolean) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(rx, 0, rz);
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, len, 6), flesh); up.position.y = -len / 2; g.add(up);
      const elbow = new THREE.Group(); elbow.position.y = -len; elbow.rotation.x = -0.7; g.add(elbow);
      const low = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, len * 0.9, 6), flesh); low.position.y = -len * 0.45; elbow.add(low);
      if (claws) for (let k = -1; k <= 1; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.22, 5), flesh); c.position.set(k * 0.04, -len * 0.9 - 0.1, 0); c.rotation.x = Math.PI + k * 0.1; elbow.add(c); }
      this.group.add(g); this.arms.push(g);
    };
    limb(0.42, 1.75, 0.1, 0.8, -0.5, -0.35, true); limb(-0.42, 1.7, 0.1, 0.7, -0.4, 0.35, true);
    limb(0.25, 1.2, 0.25, 0.4, -1.1, -0.5, false); limb(-0.3, 0.95, 0.25, 0.35, -1.2, 0.6, false); limb(0.05, 2.0, -0.2, 0.45, 1.0, 0.2, false);
    const sm = new THREE.SpriteMaterial({ map: tex.smoke, color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false });
    for (let i = 0; i < 30; i++) { const s = new THREE.Sprite(sm); this.group.add(s); this.smoke.push(s); }
  }
  /** `override` places him right in front of the camera for the death close-up. */
  update(dt: number, m: Monster, override?: { x: number; y: number; z: number; yaw: number }) {
    this.t += dt;
    const g = this.group;
    g.visible = override !== undefined || !(m.state === 'inLocker' || m.state === 'exitLocker');
    const ceiling = !override && m.state === 'ceiling';
    this.drop = ceiling ? 0 : Math.min(1, this.drop + dt / (m.state === 'dropping' ? 0.6 : 0.01));
    if (override) { g.position.set(override.x, override.y, override.z); g.rotation.set(0, override.yaw, 0); g.scale.set(1, 1, 1); }
    else {
      const hang = 1 - this.drop;
      g.position.set(m.x, m.y + hang * (CEIL - 0.05), m.z); g.rotation.set(0, m.yaw, 0);
      g.scale.set(1 + hang * 0.5, 1 - hang * 1.45, 1 + hang * 0.5);
    }
    const attack = m.state === 'windup' || m.state === 'dropping' || override !== undefined, fast = m.chasing ? 2.2 : 1;
    this.arms.forEach((a, i) => { if (i < 2) a.rotation.x = (override ? -2.6 : attack ? -1.9 : -0.5) + Math.sin(this.t * 2.3 * fast + i * 2) * 0.25; else a.rotation.z += Math.sin(this.t * 3 + i) * 0.004; });
    this.faces.forEach((f, i) => { f.position.x += Math.sin(this.t * (1.3 + i * 0.4) + i) * 0.0008; f.rotation.z += Math.sin(this.t * 2.1 + i * 1.7) * 0.003; });
    this.smoke.forEach((s, i) => {
      const ph = (this.t * (0.25 + (i % 5) * 0.05) * fast + i * 0.137) % 1, y = (i / this.smoke.length) * 2.3, r = 0.15 + 0.7 * (1 - y / 2.5) + ph * 0.25, a = i * 2.4 + this.t * 0.6 * (i % 2 ? 1 : -1);
      s.position.set(Math.cos(a) * r, Math.max(0.1, y - ph * 0.3), Math.sin(a) * r - 0.1); s.scale.setScalar(0.7 + (1 - y / 2.5) * 0.9 + ph * 0.4);
    });
  }
}
