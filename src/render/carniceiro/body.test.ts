import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeGooMaterial, type BodyUniforms } from './body';
import { Smoke, SMOKE_COUNT } from './smoke';

describe('gosma', () => {
  it('o shader recebe os uniforms e o deslocamento', () => {
    const g = makeGooMaterial();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    g.material.onBeforeCompile(shader as never, null as never);
    for (const k of ['uTime', 'uAmp', 'uFreq', 'uSpeed', 'uLean', 'uStretchY', 'uSquash', 'uPulse', 'uConvulse']) {
      expect(shader.uniforms[k]).toBe(g.uniforms[k as keyof BodyUniforms]);
      expect(shader.vertexShader).toContain(k);
    }
    expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
    expect(shader.vertexShader).not.toContain('#include <beginnormal_vertex>');
  });
  it('tem rim para não sumir sem lanterna', () => { expect(makeGooMaterial().material.emissiveIntensity).toBeGreaterThan(0); });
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
