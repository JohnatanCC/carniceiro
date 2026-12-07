import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Cauda, CAUDA_SEGS } from './cauda';
import { Rastro } from './rastro';
import { makeGooMaterial } from './body';

const bounds = (c: Cauda) => { c.mesh.geometry.computeBoundingBox(); return c.mesh.geometry.boundingBox!; };
const finite = (c: Cauda) => Array.from(c.mesh.geometry.attributes.position.array as Float32Array).every(Number.isFinite);
const ring = (c: Cauda, k: number) => {
  const pos = c.mesh.geometry.attributes.position, pts: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, k * 8 + i));
  const centre = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / 8);
  return { centre, radius: pts[0].distanceTo(centre) };
};

describe('cauda de serpente', () => {
  it('sai do alto, sob o tronco, desce ao chão e segue o rastro, afinando', () => {
    const r = new Rastro(); for (let x = 0; x <= 5; x += 0.05) r.push(x, 0, 0);
    const c = new Cauda(); c.update(r, 0, 0);
    const b = bounds(c);
    expect(b.max.y).toBeGreaterThan(1.1); expect(b.max.y).toBeLessThan(1.6);
    expect(b.min.y).toBeGreaterThan(-0.1);
    expect(b.max.x).toBeGreaterThan(4.9); expect(b.min.x).toBeLessThan(2.2); expect(b.min.x).toBeGreaterThan(1);
    const top = ring(c, 0), tip = ring(c, CAUDA_SEGS);
    expect(top.centre.x).toBeCloseTo(5, 1); expect(top.centre.y).toBeGreaterThan(1.1);
    expect(tip.centre.y).toBeLessThan(0.2); expect(tip.radius).toBeLessThan(top.radius * 0.4);
  });
  it('a onda desloca a cauda de lado, não a base do tronco', () => {
    const r = new Rastro(); for (let x = 0; x <= 5; x += 0.05) r.push(x, 0, 0);
    const a = new Cauda(), b = new Cauda(); a.update(r, 0, 0); b.update(r, 0.3, 0);
    expect(Math.abs(ring(b, 0).centre.z - ring(a, 0).centre.z)).toBeLessThan(0.01);
    const side = Array.from({ length: CAUDA_SEGS + 1 }, (_, k) => Math.abs(ring(b, k).centre.z - ring(a, k).centre.z));
    expect(Math.max(...side)).toBeGreaterThan(0.1); expect(Math.max(...side)).toBeLessThan(0.35);
  });
  it('curva de 90° e rastro vazio não geram NaN', () => {
    const r = new Rastro(), c = new Cauda();
    c.update(r, 0.2, 1); expect(finite(c)).toBe(true);
    for (let x = 0; x <= 2; x += 0.05) r.push(x, 0, 0); for (let z = 0; z <= 2; z += 0.05) r.push(2, 0, z);
    c.update(r, 0.2, 2); expect(finite(c)).toBe(true);
    r.push(40, 0, 40); c.update(r, 0.2, 3);
    const b = bounds(c);
    expect(finite(c)).toBe(true); expect(b.max.x - b.min.x).toBeLessThan(2); expect(b.min.x).toBeGreaterThan(38);
  });
  it('encolhida (len curto) fica toda perto da cabeça', () => {
    const r = new Rastro(); for (let x = 0; x <= 5; x += 0.05) r.push(x, 0, 0);
    const c = new Cauda(); c.update(r, 0, 0, 1.2, 0.6);
    expect(bounds(c).min.x).toBeGreaterThan(3.6);
  });
  it('usa o material da gosma, tem a poça no chão e libera tudo', () => {
    const c = new Cauda();
    expect(c.uniforms.uTime).toBeDefined(); expect(c.mesh.frustumCulled).toBe(false);
    const r = new Rastro(); r.push(3, 3.5, 4); c.update(r, 0, 0);
    expect(c.pool.position.x).toBeCloseTo(3); expect(c.pool.position.y).toBeGreaterThan(3.5); expect(c.pool.position.y).toBeLessThan(3.6);
    let n = 0; c.mesh.geometry.addEventListener('dispose', () => n++); c.pool.geometry.addEventListener('dispose', () => n++);
    c.dispose(); expect(n).toBe(2);
  });
  it('makeGooMaterial liga os uniforms ao shader', () => {
    const { material, uniforms } = makeGooMaterial();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.uTime).toBe(uniforms.uTime); expect(shader.vertexShader).toContain('cDeform');
    expect(material.emissiveIntensity).toBeGreaterThan(0);
  });
});
