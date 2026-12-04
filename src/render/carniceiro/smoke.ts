import * as THREE from 'three';

export const SMOKE_COUNT = 30;
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();

/** Smoke wisps around the body edge: one InstancedMesh of camera-facing quads (1 draw call). */
export class Smoke {
  readonly mesh: THREE.InstancedMesh;
  private t = 0;
  constructor(tex: THREE.Texture, count = SMOKE_COUNT) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }); // the mesh's own matrix can be mirrored on the ceiling
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, count);
    this.mesh.frustumCulled = false;
  }
  /**
   * `intensity` scales every wisp (0 hides them); `speed` makes them churn faster;
   * `center`/`radius` move the column (the locker gap uses a small one).
   */
  update(dt: number, cam: THREE.Camera, intensity: number, speed = 1, center?: THREE.Vector3, radius = 1) {
    this.t += dt * speed;
    // billboard built in world space, then brought into the parent's space (works with a mirrored parent on the ceiling)
    cam.getWorldQuaternion(_q);
    const parent = this.mesh.parent;
    if (parent) _inv.copy(parent.matrixWorld).invert(); else _inv.identity();
    const n = this.mesh.count, cx = center?.x ?? 0, cy = center?.y ?? 0, cz = center?.z ?? 0;
    for (let i = 0; i < n; i++) {
      const ph = (this.t * (0.25 + (i % 5) * 0.05) + i * 0.137) % 1, y = (i / n) * 2.3 * radius;
      const r = (0.15 + 0.7 * (1 - y / 2.5) + ph * 0.25) * radius, a = i * 2.4 + this.t * 0.6 * (i % 2 ? 1 : -1);
      _p.set(cx + Math.cos(a) * r, cy + Math.max(0.1 * radius, y - ph * 0.3 * radius), cz + Math.sin(a) * r - 0.1 * radius);
      _s.setScalar(Math.max(1e-4, (0.7 + (1 - y / 2.5) * 0.9 + ph * 0.4) * radius * intensity));
      if (parent) _p.applyMatrix4(parent.matrixWorld);
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s).premultiply(_inv));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
