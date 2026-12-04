import { describe, it, expect } from 'vitest';
import { makeFaceGeometry, makeFaceMaterial, MORPHS } from './faceGeo';

const deltas = (name: (typeof MORPHS)[number]) => {
  const g = makeFaceGeometry(1), base = g.attributes.position, m = g.morphAttributes.position[MORPHS.indexOf(name)];
  return { g, base, m };
};

describe('geometria do rosto', () => {
  it('tem os 5 morph targets com o mesmo número de vértices', () => {
    const g = makeFaceGeometry(1), n = g.attributes.position.count;
    expect(g.morphAttributes.position).toHaveLength(MORPHS.length);
    for (const a of g.morphAttributes.position) expect(a.count).toBe(n);
    expect(g.morphTargetsRelative).toBe(true);
    expect(g.attributes.color.count).toBe(n);
  });
  it('cada expressão mexe alguma coisa', () => {
    for (const name of MORPHS) {
      const { m } = deltas(name); let sum = 0;
      for (let i = 0; i < m.count; i++) sum += Math.abs(m.getX(i)) + Math.abs(m.getY(i)) + Math.abs(m.getZ(i));
      expect(sum).toBeGreaterThan(0.01);
    }
  });
  it('jawOpen move o queixo para baixo e deixa a testa parada', () => {
    const { base, m } = deltas('jawOpen'); let chin = 0, brow = 0;
    for (let i = 0; i < base.count; i++) {
      if (base.getY(i) < -0.1) chin += m.getY(i);
      if (base.getY(i) > 0.05) brow += Math.abs(m.getY(i));
    }
    expect(chin).toBeLessThan(0);
    expect(brow).toBeLessThan(1e-6);
  });
  it('scream é assimétrico', () => {
    const { base, m } = deltas('scream'); let l = 0, r = 0;
    for (let i = 0; i < base.count; i++) { if (base.getX(i) > 0.01) r += m.getY(i); else if (base.getX(i) < -0.01) l += m.getY(i); }
    expect(Math.abs(r - l) / Math.max(Math.abs(r), Math.abs(l))).toBeGreaterThan(0.2);
  });
  it('sementes diferentes dão rostos diferentes', () => {
    const a = makeFaceGeometry(1).attributes.position, b = makeFaceGeometry(2).attributes.position; let d = 0;
    for (let i = 0; i < a.count; i++) d += Math.abs(a.getX(i) - b.getX(i)) + Math.abs(a.getY(i) - b.getY(i));
    expect(d).toBeGreaterThan(0.01);
  });
  it('material tem brilho próprio para o escuro', () => {
    const m = makeFaceMaterial();
    expect(m.emissiveIntensity).toBeGreaterThan(0);
    expect(m.vertexColors).toBe(true);
  });
});
