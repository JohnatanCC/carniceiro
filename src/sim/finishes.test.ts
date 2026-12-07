import { describe, it, expect } from 'vitest';
import { WALL_FINISHES, FLOOR_FINISHES, wallFinish, floorFinish, LOWER_H } from './finishes';
import { SURFACES } from '../render/textureSet';

const ids = new Set<string>(SURFACES.map((s) => s.id));

describe('finishes', () => {
  it('every finish uses a texture that exists', () => {
    for (const f of [...WALL_FINISHES, ...FLOOR_FINISHES]) {
      expect(ids.has(f.tex)).toBe(true);
      if (f.lower) expect(ids.has(f.lower.tex)).toBe(true);
    }
  });
  it('only paint is tinted: plaster and the dado', () => {
    for (const f of [...WALL_FINISHES, ...FLOOR_FINISHES]) {
      if (f.tint !== undefined) expect(f.tex).toBe('reboco');
      if (f.lower?.tint !== undefined) expect(f.lower.tex).toBe('barrado');
    }
  });
  it('keeps the ids maps were saved with, and adds sparse grass', () => {
    for (const id of 'abcdefgh') { expect(wallFinish(id).id).toBe(id); expect(floorFinish(id).id).toBe(id); }
    expect(floorFinish('i').tex).toBe('grama');
  });
  it('the green half wall has a dado up to 1.2 m', () => {
    expect(LOWER_H).toBe(1.2);
    expect(wallFinish('a').lower?.tex).toBe('barrado');
  });
});
