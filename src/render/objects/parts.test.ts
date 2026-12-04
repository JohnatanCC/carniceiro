import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { bakedInstMat, Parts } from './parts';
import * as M from './models';

const ALL_GEOS = (): Record<string, THREE.BufferGeometry> => ({
  pallet: M.palletGeo(), crate: M.crateGeo(), splinter: M.splinterGeo(), plank: M.plankPieceGeo(),
  lockerBody: M.lockerBodyGeo(), lockerDoor: M.lockerDoorGeo(), padlock: M.padlockGeo(),
  drawerBody: M.drawerBodyGeo(), drawer: M.drawerGeo(), cabinetBody: M.cabinetBodyGeo(), cabinetDoor: M.cabinetDoorGeo(), fog: M.fogQuadGeo(),
});

describe('material instanciado', () => {
  it('lê ibaked por instância', () => {
    const m = bakedInstMat({});
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    expect(sh.vertexShader).toContain('attribute vec3 ibaked');
    expect(sh.vertexShader).not.toContain('attribute vec3 baked;');
    expect(sh.fragmentShader).toContain('vIBaked');
  });
});

describe('Parts', () => {
  it('começa com tudo escondido e guarda a luz', () => {
    const p = new Parts(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4), m = new THREE.Matrix4(), s = new THREE.Vector3();
    p.mesh.getMatrixAt(0, m); s.setFromMatrixScale(m); expect(s.x).toBe(0);
    p.light(2, [0.5, 0.4, 0.3]);
    expect(p.mesh.geometry.getAttribute('ibaked').getX(2)).toBeCloseTo(0.5);
    p.set(1, new THREE.Matrix4().makeTranslation(1, 2, 3)); p.mesh.getMatrixAt(1, m);
    expect(new THREE.Vector3().setFromMatrixPosition(m).y).toBe(2);
    p.hide(1); p.mesh.getMatrixAt(1, m); s.setFromMatrixScale(m); expect(s.x).toBe(0);
  });
  it('cada Parts tem a sua cópia da geometria (o atributo por instância não vaza)', () => {
    const g = new THREE.BoxGeometry(), a = new Parts(g, new THREE.MeshBasicMaterial(), 2), b = new Parts(g, new THREE.MeshBasicMaterial(), 3);
    expect(a.mesh.geometry).not.toBe(b.mesh.geometry);
  });
});

describe('modelos', () => {
  it('cada geometria cabe na sua célula e tem a base no chão', () => {
    for (const [name, g] of Object.entries(ALL_GEOS())) {
      g.computeBoundingBox(); const b = g.boundingBox!;
      expect(b.min.y, name).toBeGreaterThanOrEqual(-1e-3);
      if (name !== 'pallet' && name !== 'fog') {
        expect(b.max.x - b.min.x, name).toBeLessThanOrEqual(1);
        expect(b.max.z - b.min.z, name).toBeLessThanOrEqual(1);
      }
      expect(g.getAttribute('uv'), name).toBeDefined();
      expect(g.getAttribute('normal'), name).toBeDefined();
    }
  });
  it('estrado tem 2,3 m e ~0,95 de largura; porta do armário gira na dobradiça', () => {
    const p = M.palletGeo(); p.computeBoundingBox();
    expect(p.boundingBox!.max.y).toBeCloseTo(2.3, 1);
    expect(p.boundingBox!.max.x - p.boundingBox!.min.x).toBeLessThanOrEqual(0.96);
    const d = M.lockerDoorGeo(); d.computeBoundingBox();
    expect(d.boundingBox!.min.x).toBeCloseTo(0, 2);
    const cd = M.cabinetDoorGeo(); cd.computeBoundingBox();
    expect(cd.boundingBox!.min.x).toBeCloseTo(0, 2);
  });
});
