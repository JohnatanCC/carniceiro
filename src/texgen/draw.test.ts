import { describe, it, expect } from 'vitest';
import { SURFACES, MATERIALS, DECALS, VARIANTS, textureFiles } from '../render/textureSet';
import { drawSurface, drawMaterial } from './surfaces';
import { drawDecal } from './decals';
import { inPalette, PALETTE_WEAR } from './palette';
import type { Pixels } from './pixels';

const opaqueOffPalette = (p: Pixels) => {
  let bad = 0;
  for (let i = 0; i < p.data.length; i += 4) if (p.data[i + 3] !== 0 && !inPalette(p.data[i], p.data[i + 1], p.data[i + 2])) bad++;
  return bad;
};
const transparent = (p: Pixels) => { let n = 0; for (let i = 3; i < p.data.length; i += 4) if (p.data[i] === 0) n++; return n; };
const diff = (a: Pixels, b: Pixels) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) n++; return n / (a.w * a.h); };
const wear = new Set(PALETTE_WEAR);

describe('surfaces', () => {
  for (const s of SURFACES) for (const v of VARIANTS) {
    it(`${s.id}_${v}: 64×64, opaque, palette only`, () => {
      const p = drawSurface(s.id, v);
      expect([p.w, p.h]).toEqual([64, 64]);
      expect(opaqueOffPalette(p)).toBe(0);
      expect(transparent(p)).toBe(0);
    });
  }
  for (const s of SURFACES) {
    it(`${s.id}: b and c are subtle variations of a`, () => {
      const a = drawSurface(s.id, 'a');
      for (const v of ['b', 'c'] as const) { const d = diff(a, drawSurface(s.id, v)); expect(d).toBeGreaterThanOrEqual(0.02); expect(d).toBeLessThanOrEqual(0.2); }
    });
    it(`${s.id}: the clean base has no wear colours, and drawing is deterministic`, () => {
      const a = drawSurface(s.id, 'a');
      for (let i = 0; i < a.data.length; i += 4) expect(wear.has((a.data[i] << 16) | (a.data[i + 1] << 8) | a.data[i + 2])).toBe(false);
      expect(drawSurface(s.id, 'a').data).toEqual(a.data);
    });
  }
});

describe('materials', () => {
  for (const m of MATERIALS) it(`${m.id}: 64×64, opaque, palette only`, () => {
    const p = drawMaterial(m.id);
    expect([p.w, p.h]).toEqual([64, 64]); expect(opaqueOffPalette(p)).toBe(0); expect(transparent(p)).toBe(0);
  });
});

describe('decals', () => {
  for (const d of DECALS) it(`${d.id}: size, clear 1 px border, palette only, enough ink`, () => {
    const p = drawDecal(d.id);
    expect([p.w, p.h]).toEqual([d.w, d.h]);
    expect(opaqueOffPalette(p)).toBe(0);
    for (let x = 0; x < p.w; x++) for (const y of [0, p.h - 1]) expect(p.data[(y * p.w + x) * 4 + 3]).toBe(0);
    for (let y = 0; y < p.h; y++) for (const x of [0, p.w - 1]) expect(p.data[(y * p.w + x) * 4 + 3]).toBe(0);
    expect(1 - transparent(p) / (p.w * p.h)).toBeGreaterThanOrEqual(0.08);
    expect(drawDecal(d.id).data).toEqual(p.data);
  });
  it('wall decals are at most 64 px wide', () => {
    for (const d of DECALS) if (d.where !== 'chao') expect(d.w).toBeLessThanOrEqual(64);
  });
});

it('lists 72 distinct files', () => {
  const f = textureFiles();
  expect(new Set(f).size).toBe(f.length);
  expect(f.length).toBe(17 * 3 + 5 + 16);
});
