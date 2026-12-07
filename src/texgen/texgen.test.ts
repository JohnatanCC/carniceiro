import { describe, it, expect } from 'vitest';
import { deflateSync, inflateSync } from 'node:zlib';
import { PALETTE, inPalette } from './palette';
import { blank, set, get, hash2 } from './pixels';
import { encodePng } from './png';

describe('palette', () => {
  it('has 40–56 distinct colours', () => {
    expect(new Set(PALETTE).size).toBe(PALETTE.length);
    expect(PALETTE.length).toBeGreaterThanOrEqual(40);
    expect(PALETTE.length).toBeLessThanOrEqual(56);
  });
  it('knows its own colours', () => {
    const c = PALETTE[3];
    expect(inPalette((c >> 16) & 255, (c >> 8) & 255, c & 255)).toBe(true);
    expect(inPalette(1, 2, 3)).toBe(false);
  });
});

describe('pixels', () => {
  it('set wraps around the edges', () => {
    const p = blank(64, 64); set(p, -1, 64, 0x102030);
    expect(get(p, 63, 0)).toEqual([0x10, 0x20, 0x30, 255]);
  });
  it('hash2 is deterministic and spread over [0, 1)', () => {
    expect(hash2(7, 3, 4)).toBe(hash2(7, 3, 4));
    const v = Array.from({ length: 1000 }, (_, i) => hash2(1, i, 0));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...v)).toBeLessThan(1);
    expect(v.filter((x) => x < 0.5).length).toBeGreaterThan(400);
    expect(v.filter((x) => x < 0.5).length).toBeLessThan(600);
  });
});

describe('png', () => {
  it('writes a PNG whose pixels inflate back', () => {
    const p = blank(2, 2, 0xff0000), png = encodePng(p, (b) => new Uint8Array(deflateSync(b)));
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(png.buffer, png.byteOffset);
    expect(dv.getUint32(16)).toBe(2); expect(dv.getUint32(20)).toBe(2); expect(png[24]).toBe(8); expect(png[25]).toBe(6);
    // IDAT starts after the 8-byte signature and the 25-byte IHDR chunk
    const len = dv.getUint32(33), raw = inflateSync(png.slice(41, 41 + len));
    expect([...raw]).toEqual([0, 255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 255]);
  });
});
