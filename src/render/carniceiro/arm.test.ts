import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { armAngles, Arms, ARMS, SEGMENTS_PER_ARM } from './arm';
import { Body } from './body';
import type { ArmMode } from './choreo';

const MODES: ArmMode[] = ['hang', 'grope', 'reach', 'crawl', 'spread', 'limp', 'thrash', 'slam', 'ceiling', 'closeup'];
const visibleInstances = (a: Arms) => {
  const m = new THREE.Matrix4(), s = new THREE.Vector3(); let n = 0;
  for (let i = 0; i < a.mesh.count; i++) { a.mesh.getMatrixAt(i, m); s.setFromMatrixScale(m); if (s.x > 0.001) n++; }
  return n;
};

describe('armAngles', () => {
  it('rastejar alterna os braços', () => {
    const a = armAngles('crawl', 0.3, 0, 1), b = armAngles('crawl', 0.3, 0.5, 1);
    expect(Math.abs(a.shoulderX - b.shoulderX)).toBeGreaterThan(0.3);
  });
  it('rastejar acelera com a velocidade', () => {
    const cycles = (speed: number) => {
      let n = 0, prev = armAngles('crawl', 0, 0, speed).shoulderX, mid = (armAngles('crawl', 0, 0, speed).shoulderX + armAngles('crawl', 0, 0.5, speed).shoulderX) / 2;
      for (let t = 0.01; t < 6; t += 0.01) { const v = armAngles('crawl', t, 0, speed).shoulderX; if ((prev - mid) * (v - mid) < 0) n++; prev = v; }
      return n;
    };
    expect(cycles(2)).toBeGreaterThan(cycles(1));
  });
  it('bote abre os braços para trás com a mão aberta', () => {
    const a = armAngles('spread', 0, 0, 1);
    expect(a.shoulderX).toBeGreaterThan(0.6);
    expect(a.curl).toBeLessThan(0.1);
  });
  it('golpe na barricada desce mais rápido do que sobe', () => {
    let up = 0, down = 0, prev = armAngles('slam', 0, 0, 1).shoulderX;
    for (let t = 0.001; t <= 0.55; t += 0.001) { const v = armAngles('slam', t, 0, 1).shoulderX; if (v < prev) up += 0.001; else if (v > prev) down += 0.001; prev = v; }
    expect(down).toBeLessThan(up);
    expect(down).toBeGreaterThan(0);
  });
  it('ângulos sempre finitos', () => {
    for (const m of MODES) for (let t = 0; t < 5; t += 0.07) for (const v of Object.values(armAngles(m, t, 0.3, 1.5))) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('Arms', () => {
  it('todos os braços numa InstancedMesh só', () => {
    const a = new Arms(new Body());
    expect(SEGMENTS_PER_ARM).toBe(13);
    expect(a.mesh.isInstancedMesh).toBe(true);
    expect(a.mesh.count).toBe(ARMS * SEGMENTS_PER_ARM);
  });
  it('braços visíveis depois de update', () => {
    const a = new Arms(new Body());
    for (let i = 0; i < 120; i++) a.update(1 / 60, 'grope', 1, i / 60);
    expect(visibleInstances(a)).toBeGreaterThan(20);
  });
  it('modo só dedos esconde braços e mostra 2 mãos × 5 dedos × 2 falanges', () => {
    const a = new Arms(new Body());
    a.setFingersOnly(true, new THREE.Vector3(0, 1, 0.5), new THREE.Vector3(0, 0, 1));
    a.update(1 / 60, 'hang', 1, 0);
    expect(visibleInstances(a)).toBe(20);
    a.setFingersOnly(false);
    for (let i = 0; i < 120; i++) a.update(1 / 60, 'hang', 1, i / 60);
    expect(visibleInstances(a)).toBeGreaterThan(20);
  });
});
