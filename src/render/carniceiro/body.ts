import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BodyPose } from './choreo';

type U = { value: number };
export interface BodyUniforms { uTime: U; uAmp: U; uFreq: U; uSpeed: U; uLean: U; uStretchY: U; uSquash: U; uPulse: U; uConvulse: U }

/** Overlapping blobs that make the silhouette: [height, radius]. */
const BLOBS: [number, number][] = [[0.55, 0.52], [1.2, 0.5], [1.85, 0.4]];

const GLSL_HEAD = /* glsl */ `
uniform float uTime, uAmp, uFreq, uSpeed, uLean, uStretchY, uSquash, uPulse, uConvulse;
float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 cDeform(vec3 p, vec3 n) {
  float t = uTime * uSpeed;
  float d = (cNoise(p * uFreq + vec3(0.0, t, t * 0.7)) - 0.5) * 2.0 * uAmp
          + (cNoise(p * uFreq * 2.3 - vec3(t * 1.3, 0.0, t)) - 0.5) * uAmp * 0.6
          + (cNoise(p * 9.0 + vec3(uTime * 14.0)) - 0.5) * 0.14 * uConvulse
          + sin(uTime * (1.5 + uPulse * 2.5) - p.y * 2.0) * 0.022 * uPulse;
  vec3 q = p + n * d;
  q.y *= uStretchY; q.xz *= uSquash;
  q.z += uLean * q.y * q.y * 0.25;
  return q;
}
`;
const GLSL_NORMAL = /* glsl */ `
vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
vec3 objectTangent = vec3( tangent.xyz );
#endif
vec3 cT = normalize(abs(normal.y) < 0.99 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0)));
vec3 cB = cross(normal, cT);
vec3 cP = cDeform(position, normal);
objectNormal = normalize(cross(cDeform(position + cT * 0.02, normal) - cP, cDeform(position + cB * 0.02, normal) - cP));
`;

/** The wet black goo: a standard material (it takes the flashlight and the fog) whose vertices the GPU displaces with animated noise. */
export function makeGooMaterial(uniforms: BodyUniforms = {
  uTime: { value: 0 }, uAmp: { value: 0.1 }, uFreq: { value: 1.6 }, uSpeed: { value: 0.6 }, uLean: { value: 0 },
  uStretchY: { value: 1 }, uSquash: { value: 1 }, uPulse: { value: 0.6 }, uConvulse: { value: 0 },
}): { material: THREE.MeshStandardMaterial; uniforms: BodyUniforms } {
  const material = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.35, metalness: 0, emissive: 0x120303, emissiveIntensity: 0.4 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = GLSL_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', GLSL_NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = cP;');
  };
  material.customProgramCacheKey = () => 'carniceiro-body';
  return { material, uniforms };
}

/** The dark mass: one merged mesh whose vertices the GPU displaces with animated noise. */
export class Body {
  readonly mesh: THREE.Mesh;
  readonly uniforms: BodyUniforms = {
    uTime: { value: 0 }, uAmp: { value: 0.1 }, uFreq: { value: 1.6 }, uSpeed: { value: 0.6 }, uLean: { value: 0 },
    uStretchY: { value: 1 }, uSquash: { value: 1 }, uPulse: { value: 0.6 }, uConvulse: { value: 0 },
  };
  constructor() {
    const parts = BLOBS.map(([y, r]) => new THREE.SphereGeometry(r, 32, 20).scale(1, 1.1, 0.9).translate(0, y, 0));
    const geo = mergeGeometries(parts)!; parts.forEach((p) => p.dispose());
    this.mesh = new THREE.Mesh(geo, makeGooMaterial(this.uniforms).material);
    this.mesh.frustumCulled = false; // the shader moves vertices past the bounding sphere
  }
  apply(p: BodyPose, time: number) {
    const u = this.uniforms;
    u.uTime.value = time; u.uAmp.value = p.amp; u.uFreq.value = p.freq; u.uSpeed.value = p.speed; u.uLean.value = p.lean;
    u.uStretchY.value = p.stretchY; u.uSquash.value = p.squash; u.uPulse.value = p.pulse; u.uConvulse.value = p.convulse;
  }
  /** Approximate surface point (no noise, current stretch/lean): u = angle 0..1 from the front (+z), v = height 0..1. */
  surface(u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
    const y = 0.2 + v * 1.95, a = u * Math.PI * 2;
    let r = 0.05;
    for (const [c, br] of BLOBS) { const h = (y - c) / 1.1; if (Math.abs(h) < br) r = Math.max(r, Math.sqrt(br * br - h * h)); }
    r *= 0.95;
    const U = this.uniforms, yy = y * U.uStretchY.value;
    return out.set(Math.sin(a) * r * U.uSquash.value, yy, Math.cos(a) * r * 0.9 * U.uSquash.value + U.uLean.value * yy * yy * 0.25);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
