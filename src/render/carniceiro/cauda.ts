import * as THREE from 'three';
import { makeGooMaterial, type BodyUniforms } from './body';
import { Rastro, RASTRO_LEN } from './rastro';

/**
 * The Carniceiro below the waist: a tube of black goo that stands under the bodies, bends down to the floor and
 * lies along the path he has just crawled (the trail), thinning to a tip, with a pool of shadow under him.
 * It works in world coordinates: put it beside the positioned model, not inside it.
 */
export const CAUDA_SEGS = 14;
const SIDES = 8, DOWN = 4, R_TOP = 0.33, R_FLOOR = 0.46, R_TIP = 0.05, FLAT = 0.65;
const _g = { x: 0, y: 0, z: 0 }, _h = { x: 0, y: 0, z: 0 };

export class Cauda {
  readonly mesh: THREE.Mesh; readonly pool: THREE.Mesh; readonly uniforms: BodyUniforms;
  private centre = Array.from({ length: CAUDA_SEGS + 1 }, () => new THREE.Vector3());
  private side = Array.from({ length: CAUDA_SEGS + 1 }, () => new THREE.Vector3());
  private radius = new Float32Array(CAUDA_SEGS + 1);
  private dir = new THREE.Vector3(0, 0, 1);

  constructor() {
    const n = (CAUDA_SEGS + 1) * SIDES, geo = new THREE.BufferGeometry(), index: number[] = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * 3), 3));
    for (let k = 0; k < CAUDA_SEGS; k++) for (let i = 0; i < SIDES; i++) {
      const a = k * SIDES + i, b = k * SIDES + ((i + 1) % SIDES), c = a + SIDES, d = b + SIDES;
      index.push(a, c, b, b, c, d);
    }
    for (let i = 0; i < SIDES; i++) index.push(n, i, (i + 1) % SIDES); // the lid under the bodies
    geo.setIndex(index);
    const { material, uniforms } = makeGooMaterial();
    material.side = THREE.DoubleSide;
    this.uniforms = uniforms; uniforms.uAmp.value = 0.05; uniforms.uFreq.value = 2.2;
    this.mesh = new THREE.Mesh(geo, material); this.mesh.frustumCulled = false;
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(0.8, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    this.pool.renderOrder = 1;
  }

  /**
   * Lays the tube along the trail. wave = how far (m) the tail swings from side to side as he travels;
   * rise = the height where the bodies sit; len = how much of the trail it covers (short = coiled under him).
   */
  update(rastro: Rastro, wave: number, time: number, rise = 1.2, len = RASTRO_LEN) {
    const { centre, side, radius } = this, g0 = Math.min(0.5, len * 0.3);
    this.uniforms.uTime.value = time;
    for (let k = 0; k <= CAUDA_SEGS; k++) {
      let g: number, h: number, r: number;
      if (k <= DOWN) { const u = k / DOWN; g = g0 * u * u; h = rise * Math.pow(1 - u, 1.4); r = R_TOP + (R_FLOOR - R_TOP) * u; }
      else { const v = (k - DOWN) / (CAUDA_SEGS - DOWN); g = g0 + (len - g0) * v; h = 0; r = R_TIP + (R_FLOOR - R_TIP) * Math.pow(1 - v, 0.9); }
      rastro.at(g, _g); rastro.at(g + 0.15, _h);
      const dx = _g.x - _h.x, dz = _g.z - _h.z, dl = Math.hypot(dx, dz);
      if (dl > 1e-4) this.dir.set(dx / dl, 0, dz / dl);                       // else: keep the last heading
      side[k].set(-this.dir.z, 0, this.dir.x);
      const sway = k <= 1 ? 0 : wave * Math.sin(rastro.travelled * 2.2 - k * 0.7) * Math.min(1, (k - 1) / 5);
      // on the floor the tube lies flattened, resting on it
      centre[k].set(_g.x + side[k].x * sway, _g.y + Math.max(h, r * FLAT), _g.z + side[k].z * sway);
      radius[k] = r;
    }
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute, t = new THREE.Vector3(), up = new THREE.Vector3();
    for (let k = 0; k <= CAUDA_SEGS; k++) {
      t.subVectors(centre[Math.min(CAUDA_SEGS, k + 1)], centre[Math.max(0, k - 1)]);
      if (t.lengthSq() < 1e-8) t.set(0, -1, 0); t.normalize();
      up.crossVectors(t, side[k]); if (up.lengthSq() < 1e-8) up.set(0, 1, 0); up.normalize();
      for (let i = 0; i < SIDES; i++) {
        const a = (i / SIDES) * Math.PI * 2, c = Math.cos(a) * radius[k], s = Math.sin(a) * radius[k] * (Math.abs(up.y) > 0.5 ? FLAT : 1);
        pos.setXYZ(k * SIDES + i, centre[k].x + side[k].x * c + up.x * s, centre[k].y + side[k].y * c + up.y * s, centre[k].z + side[k].z * c + up.z * s);
      }
    }
    pos.setXYZ((CAUDA_SEGS + 1) * SIDES, centre[0].x, centre[0].y, centre[0].z);
    pos.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    rastro.at(0, _g); this.pool.position.set(_g.x, _g.y + 0.03, _g.z);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.pool.geometry.dispose(); (this.pool.material as THREE.Material).dispose(); }
}
