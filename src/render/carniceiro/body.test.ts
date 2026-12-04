import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Body, type BodyUniforms } from './body';
import { Smoke, SMOKE_COUNT } from './smoke';
import { poseFor } from './choreo';

describe('corpo', () => {
  it('o shader recebe os uniforms e o deslocamento', () => {
    const b = new Body();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    (b.mesh.material as THREE.Material).onBeforeCompile(shader as never, null as never);
    for (const k of ['uTime', 'uAmp', 'uFreq', 'uSpeed', 'uLean', 'uStretchY', 'uSquash', 'uPulse', 'uConvulse']) {
      expect(shader.uniforms[k]).toBe(b.uniforms[k as keyof BodyUniforms]);
      expect(shader.vertexShader).toContain(k);
    }
    expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
    expect(shader.vertexShader).not.toContain('#include <beginnormal_vertex>');
  });
  it('apply copia a pose para os uniforms', () => {
    const b = new Body(), p = poseFor('ceiling', false).body;
    b.apply(p, 2);
    expect(b.uniforms.uSquash.value).toBe(p.squash);
    expect(b.uniforms.uStretchY.value).toBe(p.stretchY);
    expect(b.uniforms.uTime.value).toBe(2);
  });
  it('corpo é uma malha só', () => { expect(new Body().mesh.isMesh).toBe(true); });
  it('corpo tem rim para não sumir sem lanterna', () => {
    const m = new Body().mesh.material as THREE.MeshStandardMaterial;
    expect(m.emissiveIntensity).toBeGreaterThan(0);
  });
  it('surface fica perto do raio das esferas', () => {
    const p = new Body().surface(0, 0.5, new THREE.Vector3());
    expect(Math.hypot(p.x, p.z)).toBeGreaterThan(0.3);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.6);
    expect(p.y).toBeGreaterThan(0.8);
  });
  it('surface com u = 0 fica na frente (+z)', () => {
    const p = new Body().surface(0, 0.5, new THREE.Vector3());
    expect(p.z).toBeGreaterThan(Math.abs(p.x));
  });
});

describe('fumaça', () => {
  it('é uma InstancedMesh com 30 instâncias', () => {
    const s = new Smoke(new THREE.Texture());
    expect(SMOKE_COUNT).toBe(30);
    expect(s.mesh.isInstancedMesh).toBe(true);
    expect(s.mesh.count).toBe(30);
  });
  it('continua virada para a câmera com o pai espelhado (teto)', () => {
    const parent = new THREE.Group(), s = new Smoke(new THREE.Texture()), cam = new THREE.PerspectiveCamera();
    parent.add(s.mesh); parent.rotation.y = 0.3; parent.scale.y = -1; parent.updateMatrixWorld(true);
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), z = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (const a of [0, Math.PI / 4, Math.PI / 2, Math.PI]) {
      cam.position.set(Math.sin(a) * 4, 1.6, Math.cos(a) * 4); cam.lookAt(0, 1, 0); cam.updateMatrixWorld();
      s.update(1 / 60, cam, 1);
      for (const i of [0, 7, 15]) {
        s.mesh.getMatrixAt(i, m); m.premultiply(parent.matrixWorld); m.decompose(pos, q, sc);
        z.set(0, 0, 1).applyMatrix4(new THREE.Matrix4().extractRotation(m)).normalize();
        const toCam = cam.position.clone().sub(pos).normalize();
        expect(z.dot(toCam)).toBeGreaterThan(0.7);
      }
    }
  });
  it('update com intensidade 0 esconde as instâncias', () => {
    const s = new Smoke(new THREE.Texture()), cam = new THREE.PerspectiveCamera();
    s.update(1 / 60, cam, 0); const m = new THREE.Matrix4(), v = new THREE.Vector3();
    s.mesh.getMatrixAt(0, m); v.setFromMatrixScale(m);
    expect(v.x).toBeLessThan(1e-3);
    s.update(1 / 60, cam, 1); s.mesh.getMatrixAt(0, m); v.setFromMatrixScale(m);
    expect(v.x).toBeGreaterThan(0.3);
  });
});
