import * as THREE from 'three';
import { GameMap, H, W, B_LOCKER, B_RUBBLE, B_TALL, idx, isOpen, VOID } from '../sim/map';

export type RGB = [number, number, number];
export type LightFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => RGB;
export type V3 = [number, number, number];

/** Lambert material whose light comes from a baked per-vertex colour (emissive) plus real lights. */
export function bakedMat(params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 baked;\nvarying vec3 vBaked;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBaked = baked;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBaked;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBaked;');
  };
  return m;
}

function seesLamp(map: GameMap, lvl: number, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / 0.25));
  for (let s = 0; s <= n; s++) {
    const cx = Math.floor(ax + (dx * s) / n), cz = Math.floor(az + (dz * s) / n);
    if (!isOpen(map, lvl, cx, cz)) return false;
    const b = map.block[lvl][idx(cx, cz)];
    if (b === B_LOCKER || b === B_RUBBLE || b === B_TALL) { if (s < n - 2) return false; }
  }
  return true;
}
/** Static lamp light at a point: distance falloff, facing, and wall occlusion on the grid. */
export function makeLight(map: GameMap): LightFn {
  const yardId = map.zones.find((z) => z.kind === 'yard')?.id ?? -2;
  return (x, y, z, nx, ny, nz) => {
    const lvl = y >= H - 0.06 ? 1 : 0;
    let r = 0.016, g = 0.017, b = 0.02;
    const cx = Math.floor(x), cz = Math.floor(z);
    if (cx >= 0 && cz >= 0 && cx < W && cz < W && map.zoneOf[0][idx(cx, cz)] === yardId && (lvl === 0 || map.cells[1][idx(cx, cz)] === VOID)) { r += 0.03; g += 0.04; b += 0.055; }
    for (const L of map.lamps) {
      if (L.level !== lvl) continue;
      const dx = L.x - x, dy = L.y - y, dz = L.z - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 150) continue;
      if (!seesLamp(map, lvl, L.x, L.z, x, z)) continue;
      const d = Math.sqrt(d2) || 1e-3, ndl = Math.max(0.3, (nx * dx + ny * dy + nz * dz) / d);
      const a = (L.power * 1.5 * ndl) / (1 + d2 * 0.3);
      r += L.color[0] * a; g += L.color[1] * a; b += L.color[2] * a;
    }
    return [Math.min(1.1, r), Math.min(1.1, g), Math.min(1.1, b)];
  };
}

export class GeoBuilder {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private b: number[] = []; private i: number[] = [];
  constructor(private light: LightFn) {}
  /** Corners counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number][]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4, cz = (a[2] + b[2] + c[2] + d[2]) / 4;
    const base = this.p.length / 3;
    [a, b, c, d].forEach((v, k) => {
      this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.u.push(uv[k][0], uv[k][1]);
      const L = this.light(v[0] + (cx - v[0]) * 0.15 + nx * 0.08, v[1] + (cy - v[1]) * 0.15 + ny * 0.08, v[2] + (cz - v[2]) * 0.15 + nz * 0.08, nx, ny, nz);
      this.b.push(L[0], L[1], L[2]);
    });
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  add(geom: THREE.BufferGeometry, m: THREE.Matrix4, uvScale = 1) {
    const pos = geom.getAttribute('position'), nor = geom.getAttribute('normal'), uv = geom.getAttribute('uv');
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(), nn = new THREE.Vector3(), base = this.p.length / 3;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m); nn.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z); this.u.push(uv ? uv.getX(k) * uvScale : 0, uv ? uv.getY(k) * uvScale : 0);
      const L = this.light(v.x + nn.x * 0.12, v.y + nn.y * 0.12, v.z + nn.z * 0.12, nn.x, nn.y, nn.z);
      this.b.push(L[0], L[1], L[2]);
    }
    const ix = geom.getIndex();
    if (ix) for (let k = 0; k < ix.count; k++) this.i.push(base + ix.getX(k)); else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
    geom.dispose();
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY = 0, uvScale = 1) {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    this.add(new THREE.BoxGeometry(sx, sy, sz), m, uvScale);
  }
  get empty() { return this.i.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('baked', new THREE.Float32BufferAttribute(this.b, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
/** Gives a standalone geometry (for moving objects) a constant baked colour sampled at its resting place. */
export function bakeConstant(geom: THREE.BufferGeometry, c: RGB): THREE.BufferGeometry {
  const n = geom.getAttribute('position').count, arr = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { arr[k * 3] = c[0]; arr[k * 3 + 1] = c[1]; arr[k * 3 + 2] = c[2]; }
  geom.setAttribute('baked', new THREE.BufferAttribute(arr, 3));
  return geom;
}
