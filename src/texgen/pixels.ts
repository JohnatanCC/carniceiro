/** A small RGBA image the texture generator draws into; x/y wrap around, so every drawing tiles seamlessly. */
export interface Pixels { w: number; h: number; data: Uint8ClampedArray }

export function blank(w: number, h: number, rgb?: number): Pixels {
  const p = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  if (rgb !== undefined) rect(p, 0, 0, w, h, rgb);
  return p;
}
const wrap = (v: number, n: number) => ((Math.floor(v) % n) + n) % n;
export function set(p: Pixels, x: number, y: number, rgb: number, a = 255) {
  const i = (wrap(y, p.h) * p.w + wrap(x, p.w)) * 4;
  p.data[i] = (rgb >> 16) & 255; p.data[i + 1] = (rgb >> 8) & 255; p.data[i + 2] = rgb & 255; p.data[i + 3] = a;
}
/** Same as set, but without wrapping: off-image pixels are dropped (decals keep a clear border). */
export function put(p: Pixels, x: number, y: number, rgb: number) {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  set(p, x, y, rgb);
}
export function get(p: Pixels, x: number, y: number): [number, number, number, number] {
  const i = (wrap(y, p.h) * p.w + wrap(x, p.w)) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]];
}
export const rgbAt = (p: Pixels, x: number, y: number) => { const [r, g, b] = get(p, x, y); return (r << 16) | (g << 8) | b; };
export function rect(p: Pixels, x: number, y: number, w: number, h: number, rgb: number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(p, x + i, y + j, rgb);
}
export const clone = (p: Pixels): Pixels => ({ w: p.w, h: p.h, data: new Uint8ClampedArray(p.data) });

/** Integer hash of (seed, x, y) → [0, 1). Same inputs, same value, anywhere (texture art and map-wide picks). */
export function hash2(seed: number, x: number, y: number): number {
  let h = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(x | 0, 0x165667b1) ^ Math.imul(y | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
