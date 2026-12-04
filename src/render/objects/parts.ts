import * as THREE from 'three';
import type { RGB } from '../builder';

/** Like `bakedMat`, but the baked lamp light comes per instance (`ibaked`), so one InstancedMesh serves the whole school. */
export function bakedInstMat(params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 ibaked;\nvarying vec3 vIBaked;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIBaked = ibaked;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vIBaked;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vIBaked;');
  };
  m.customProgramCacheKey = () => 'baked-instanced';
  return m;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** One kind of part for every object of a type: an InstancedMesh with a baked light per instance. */
export class Parts {
  readonly mesh: THREE.InstancedMesh;
  private light_: THREE.InstancedBufferAttribute;
  private dirty = false;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
    const g = geo.clone(); // the per-instance attribute must not leak into other users of `geo`
    this.light_ = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3).fill(0.3), 3);
    g.setAttribute('ibaked', this.light_);
    this.mesh = new THREE.InstancedMesh(g, mat, Math.max(1, count));
    this.mesh.count = count;
    this.mesh.frustumCulled = false; // instances are spread over the whole map
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, ZERO);
  }
  set(i: number, m: THREE.Matrix4) { this.mesh.setMatrixAt(i, m); this.dirty = true; }
  hide(i: number) { this.mesh.setMatrixAt(i, ZERO); this.dirty = true; }
  light(i: number, c: RGB) { this.light_.setXYZ(i, c[0], c[1], c[2]); this.light_.needsUpdate = true; }
  flush() { if (this.dirty) { this.mesh.instanceMatrix.needsUpdate = true; this.dirty = false; } }
  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
