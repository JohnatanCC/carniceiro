import { P } from './palette';
import { blank, set, rect, hash2, rgbAt, type Pixels } from './pixels';
import type { SurfaceId, MaterialId, Variant } from '../render/textureSet';

/**
 * Clean base textures in pixel art (64×64 = 2×2 m). Everything is drawn with wrap-around, so the tiles join with no seam.
 * Variations b and c change one or two "units" (a brick, a tile, a plank, a panel) just enough to break the repetition;
 * wear (stains, mould, blood) never goes here: it is a decal (decals.ts).
 */
type Ramp = readonly number[];
const S = 64;

/** Pixel grain over an area: each pixel moves one step up or down its ramp with probability `amt`. */
function grain(p: Pixels, ramp: Ramp, seed: number, amt: number, x0 = 0, y0 = 0, w = S, h = S) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const r = hash2(seed, x, y);
    if (r >= amt) continue;
    const c = rgbAt(p, x, y), k = ramp.indexOf(c);
    if (k < 0) continue;
    const up = hash2(seed + 7, x, y) < 0.5, n = Math.max(0, Math.min(ramp.length - 1, k + (up ? 1 : -1)));
    set(p, x, y, ramp[n]);
  }
}
/** Recolour every pixel of `from` inside a rect to the colour `steps` along `ramp` (a unit gets darker or lighter, grain kept). */
function shiftUnit(p: Pixels, ramp: Ramp, x0: number, y0: number, w: number, h: number, steps: number) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const k = ramp.indexOf(rgbAt(p, x, y));
    if (k >= 0) set(p, x, y, ramp[Math.max(0, Math.min(ramp.length - 1, k + steps))]);
  }
}
/** A thin hairline (a crack in a tile, a scratch), random-walking from (x, y) for `len` pixels. */
function hairline(p: Pixels, x: number, y: number, len: number, seed: number, rgb: number, dx = 1, dy = 0) {
  for (let i = 0; i < len; i++) {
    set(p, x, y, rgb);
    const r = hash2(seed, i, 3);
    if (dx) { x += dx; if (r < 0.25) y--; else if (r > 0.75) y++; } else { y += dy; if (r < 0.25) x--; else if (r > 0.75) x++; }
  }
}
const pick = <T,>(arr: readonly T[], r: number) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];

const DRAW: Record<SurfaceId, (v: Variant) => Pixels> = {
  reboco: (v) => {
    const p = blank(S, S, P.plaster[3]);
    grain(p, P.plaster, 11, 0.16);
    for (let i = 0; i < 18; i++) set(p, Math.floor(hash2(12, i, 0) * S), Math.floor(hash2(12, i, 1) * S), P.plaster[1]); // pits
    if (v === 'b') { rect(p, 38, 10, 14, 9, P.plaster[2]); grain(p, P.plaster, 13, 0.2, 38, 10, 14, 9); } // a plaster repair
    if (v === 'c') { hairline(p, 6, 40, 26, 14, P.plaster[1]); rect(p, 44, 22, 10, 12, P.plaster[4]); grain(p, P.plaster, 15, 0.2, 44, 22, 10, 12); }
    return p;
  },
  barrado: (v) => {
    // rows 0–25: plaster (above 1.2 m; the game uses only the bottom 60 % of this texture); 25–27: the rail; 28–63: the dado, glossy paint
    const p = blank(S, S, P.plaster[3]);
    grain(p, P.plaster, 21, 0.14, 0, 0, S, 25);
    rect(p, 0, 25, S, 1, P.shade[2]); rect(p, 0, 26, S, 1, P.plaster[1]); rect(p, 0, 27, S, 1, P.stone[1]);
    rect(p, 0, 28, S, 32, P.plaster[2]); grain(p, P.plaster, 22, 0.1, 0, 28, S, 32);
    for (let x = 0; x < S; x += 16) for (let y = 30; y < 58; y++) if (hash2(23, x, y) < 0.7) set(p, x + 3, y, P.plaster[3]); // paint highlights
    rect(p, 0, 60, S, 4, P.stone[0]); rect(p, 0, 60, S, 1, P.stone[2]); // skirting
    if (v === 'b') { rect(p, 20, 34, 12, 14, P.plaster[1]); grain(p, P.plaster, 24, 0.15, 20, 34, 12, 14); }
    if (v === 'c') { hairline(p, 40, 30, 20, 25, P.plaster[0], 0, 1); rect(p, 6, 40, 8, 10, P.plaster[3]); }
    return p;
  },
  azulejo: (v) => {
    // 16 px tiles (50 cm), thin grout, a bevel on each tile
    const p = blank(S, S, P.plaster[3]);
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      const x0 = tx * 16, y0 = ty * 16;
      rect(p, x0 + 1, y0 + 1, 14, 1, P.plaster[4]); rect(p, x0 + 1, y0 + 1, 1, 14, P.plaster[4]);
      rect(p, x0 + 1, y0 + 15, 15, 1, P.plaster[2]); rect(p, x0 + 15, y0 + 1, 1, 15, P.plaster[2]);
    }
    for (let i = 0; i < S; i += 16) { rect(p, i, 0, 1, S, P.plaster[1]); rect(p, 0, i, S, 1, P.plaster[1]); }
    grain(p, P.plaster, 31, 0.05);
    if (v === 'b') { shiftUnit(p, P.plaster, 33, 17, 14, 14, -1); shiftUnit(p, P.plaster, 1, 49, 14, 14, -1); }
    if (v === 'c') { shiftUnit(p, P.plaster, 17, 33, 14, 14, -1); hairline(p, 2, 6, 13, 32, P.plaster[0]); hairline(p, 49, 2, 13, 33, P.plaster[1], 0, 1); }
    return p;
  },
  tijolo: (v) => {
    // 16×6 bricks with 2 px of mortar: 8 courses, every other one offset by half a brick
    const p = blank(S, S, P.stone[2]);
    for (let row = 0; row < 8; row++) for (let b = 0; b < 4; b++) {
      const x0 = b * 16 + (row % 2) * 8, y0 = row * 8, c = pick(P.brick.slice(1), hash2(41, b, row));
      for (let y = 0; y < 6; y++) for (let x = 0; x < 14; x++) set(p, x0 + x, y0 + y, c);
      for (let x = 0; x < 14; x++) set(p, x0 + x, y0, P.brick[Math.min(3, P.brick.indexOf(c) + 1)]); // lit top edge
    }
    grain(p, P.brick, 42, 0.18); grain(p, P.stone, 43, 0.25);
    if (v === 'b') { shiftUnit(p, P.brick, 16, 17, 14, 5, -1); shiftUnit(p, P.brick, 40, 41, 14, 5, -1); shiftUnit(p, P.brick, 0, 57, 14, 5, -1); }
    if (v === 'c') { rect(p, 24, 25, 5, 3, P.stone[1]); rect(p, 25, 28, 3, 2, P.stone[1]); shiftUnit(p, P.brick, 48, 9, 14, 5, -2); shiftUnit(p, P.brick, 8, 49, 14, 5, -1); }
    return p;
  },
  concreto: (v) => {
    const p = blank(S, S, P.stone[2]);
    grain(p, P.stone, 51, 0.3);
    rect(p, 0, 31, S, 1, P.stone[1]); rect(p, 0, 32, S, 1, P.stone[3]); // formwork joint
    for (const [x, y] of [[8, 14], [40, 14], [8, 46], [40, 46]]) { rect(p, x, y, 2, 2, P.shade[1]); set(p, x + 2, y + 2, P.stone[3]); } // tie holes
    if (v === 'b') { rect(p, 18, 40, 16, 10, P.stone[1]); grain(p, P.stone, 52, 0.35, 18, 40, 16, 10); }
    if (v === 'c') { rect(p, 46, 4, 14, 10, P.stone[1]); grain(p, P.stone, 54, 0.35, 46, 4, 14, 10); hairline(p, 20, 4, 24, 53, P.stone[0]); rect(p, 24, 50, 2, 2, P.shade[1]); }
    return p;
  },
  lambri: (v) => {
    // vertical planks, 8 px (25 cm) wide, with a dark groove and vertical grain
    const p = blank(S, S, P.wood[2]);
    for (let k = 0; k < 8; k++) {
      const c = pick([P.wood[2], P.wood[3], P.wood[2]], hash2(61, k, 0));
      rect(p, k * 8, 0, 7, S, c); rect(p, k * 8 + 7, 0, 1, S, P.wood[0]); rect(p, k * 8, 0, 1, S, P.wood[Math.min(4, P.wood.indexOf(c) + 1)]);
      for (let y = 0; y < S; y++) if (hash2(62, k, y) < 0.3) set(p, k * 8 + 2 + Math.floor(hash2(63, k, y) * 4), y, P.wood[P.wood.indexOf(c) - 1]);
    }
    if (v === 'b') shiftUnit(p, P.wood, 24, 0, 7, S, -1);
    if (v === 'c') { shiftUnit(p, P.wood, 48, 0, 7, S, 1); rect(p, 10, 30, 3, 2, P.wood[0]); rect(p, 41, 12, 2, 3, P.wood[1]); }
    return p;
  },
  chapa: (v) => {
    // painted metal sheet: 32 px panels with seams and rivets
    const p = blank(S, S, P.slate[1]);
    grain(p, P.slate, 71, 0.12);
    for (const i of [0, 32]) { rect(p, i, 0, 1, S, P.slate[0]); rect(p, i + 1, 0, 1, S, P.slate[2]); rect(p, 0, i, S, 1, P.slate[0]); rect(p, 0, i + 1, S, 1, P.slate[2]); }
    for (const x of [3, 29, 35, 61]) for (const y of [3, 29, 35, 61]) { set(p, x, y, P.slate[2]); set(p, x + 1, y + 1, P.shade[2]); }
    if (v === 'b') { rect(p, 8, 8, 16, 14, P.slate[0]); grain(p, P.slate, 72, 0.25, 8, 8, 16, 14); }
    if (v === 'c') { rect(p, 40, 42, 14, 10, P.slate[2]); grain(p, P.slate, 74, 0.3, 40, 42, 14, 10); rect(p, 42, 44, 5, 4, P.rust[0]); set(p, 47, 46, P.rust[1]); hairline(p, 36, 12, 22, 73, P.slate[2]); }
    return p;
  },
  ladrilho: (v) => {
    // checkerboard of 16 px tiles (50 cm) with a dark grout
    const p = blank(S, S);
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) rect(p, tx * 16, ty * 16, 16, 16, (tx + ty) % 2 ? P.stone[3] : P.earth[2]);
    grain(p, P.stone, 81, 0.12); grain(p, P.earth, 82, 0.12);
    for (let i = 0; i < S; i += 16) { rect(p, i, 0, 1, S, P.shade[2]); rect(p, 0, i, S, 1, P.shade[2]); }
    const tile = (x: number, y: number, k: number) => { shiftUnit(p, P.stone, x, y, 15, 15, k); shiftUnit(p, P.earth, x, y, 15, 15, k); };
    if (v === 'b') { tile(17, 17, -1); tile(49, 33, -1); }
    if (v === 'c') { tile(1, 33, -1); hairline(p, 33, 2, 14, 83, P.shade[2], 0, 1); hairline(p, 34, 9, 12, 84, P.shade[2]); rect(p, 6, 52, 3, 2, P.shade[2]); }
    return p;
  },
  granilite: (v) => {
    const p = blank(S, S, P.stone[3]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = hash2(91, x, y);
      if (r < 0.08) set(p, x, y, P.plaster[2]); else if (r < 0.15) set(p, x, y, P.stone[1]); else if (r < 0.18) set(p, x, y, P.shade[2]); else if (r < 0.22) set(p, x, y, P.plaster[0]);
    }
    rect(p, 0, 0, S, 1, P.slate[1]); rect(p, 0, 0, 1, S, P.slate[1]); // brass-ish divider strips every 2 m
    if (v === 'b') { rect(p, 28, 18, 18, 14, P.stone[2]); for (let i = 0; i < 40; i++) set(p, 30 + Math.floor(hash2(92, i, 0) * 14), 20 + Math.floor(hash2(92, i, 1) * 10), P.plaster[1]); }
    if (v === 'c') { hairline(p, 8, 44, 30, 93, P.stone[1]); rect(p, 46, 6, 12, 10, P.stone[2]); }
    return p;
  },
  taco: (v) => {
    // parquet in a basket weave: 16 px squares of four 4 px blocks, turning every square
    const p = blank(S, S, P.wood[3]);
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) for (let k = 0; k < 4; k++) {
      const c = pick([P.wood[2], P.wood[3], P.wood[3], P.wood[4]], hash2(101, sx * 4 + k, sy)), hor = (sx + sy) % 2 === 0;
      if (hor) { rect(p, sx * 16, sy * 16 + k * 4, 16, 4, c); rect(p, sx * 16, sy * 16 + k * 4 + 3, 16, 1, P.wood[1]); }
      else { rect(p, sx * 16 + k * 4, sy * 16, 4, 16, c); rect(p, sx * 16 + k * 4 + 3, sy * 16, 1, 16, P.wood[1]); }
    }
    grain(p, P.wood, 102, 0.12);
    if (v === 'b') { shiftUnit(p, P.wood, 16, 0, 16, 16, -1); }
    if (v === 'c') { shiftUnit(p, P.wood, 32, 36, 16, 4, -2); shiftUnit(p, P.wood, 4, 48, 4, 16, 1); }
    return p;
  },
  cimento: (v) => {
    const p = blank(S, S, P.stone[2]);
    grain(p, P.stone, 111, 0.1);
    rect(p, 0, 0, S, 1, P.stone[0]); rect(p, 0, 0, 1, S, P.stone[0]); // expansion joints every 2 m
    if (v === 'b') { for (let k = 0; k < 4; k++) hairline(p, 10 + k * 3, 20 + k * 4, 22, 112 + k, P.stone[3]); } // trowel marks
    if (v === 'c') { rect(p, 36, 36, 18, 12, P.stone[1]); grain(p, P.stone, 113, 0.2, 36, 36, 18, 12); }
    return p;
  },
  linoleo: (v) => {
    const p = blank(S, S, P.olive[2]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = hash2(121, x >> 1, y >> 1); if (r < 0.12) set(p, x, y, P.olive[1]); else if (r > 0.92) set(p, x, y, P.olive[3]); }
    rect(p, 0, 0, S, 1, P.olive[0]); // sheet seam
    if (v === 'b') { rect(p, 20, 24, 18, 10, P.olive[3]); grain(p, P.olive, 122, 0.3, 20, 24, 18, 10); }
    if (v === 'c') { hairline(p, 4, 50, 34, 123, P.olive[0]); rect(p, 44, 10, 8, 8, P.olive[1]); }
    return p;
  },
  carpete: (v) => {
    const p = blank(S, S, P.cloth[1]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = hash2(131, x, y); if (r < 0.3) set(p, x, y, P.cloth[0]); else if (r > 0.93) set(p, x, y, P.brick[1]); }
    if (v === 'b') { for (let y = 20; y < 34; y++) for (let x = 24; x < 44; x++) if (hash2(132, x, y) < 0.5) set(p, x, y, P.brick[2]); } // worn spot
    if (v === 'c') { rect(p, 0, 40, S, 1, P.cloth[0]); rect(p, 0, 41, S, 1, P.brick[1]); }
    return p;
  },
  grade: (v) => {
    // steel grating: 2 px bars every 6 px both ways over a dark void
    const p = blank(S, S, P.shade[0]);
    for (let i = 0; i < S; i++) for (let k = 0; k < S; k += 8) { set(p, k, i, P.slate[1]); set(p, k + 1, i, P.slate[2]); set(p, i, k, P.slate[1]); set(p, i, k + 1, P.slate[0]); }
    for (let k = 0; k < S; k += 32) for (let i = 0; i < S; i++) { set(p, k, i, P.slate[2]); set(p, i, k, P.slate[2]); } // frame bars
    if (v === 'b') { for (let i = 16; i < 32; i++) { set(p, 24 + (i % 3 === 0 ? 1 : 0), i, P.slate[1]); set(p, 25, i, P.shade[1]); } rect(p, 40, 40, 10, 10, P.shade[1]); }
    if (v === 'c') { for (let i = 0; i < S; i++) { set(p, i, 48, P.rust[0]); set(p, i, 49, P.rust[1]); } for (let i = 40; i < 56; i++) set(p, 16, i, P.rust[1]); }
    return p;
  },
  terra: (v) => {
    const p = blank(S, S, P.earth[1]);
    grain(p, P.earth, 141, 0.4);
    for (let i = 0; i < 26; i++) { const x = Math.floor(hash2(142, i, 0) * S), y = Math.floor(hash2(142, i, 1) * S); set(p, x, y, P.stone[2]); set(p, x + 1, y, P.stone[3]); set(p, x, y + 1, P.stone[1]); }
    if (v === 'b') { rect(p, 10, 34, 20, 12, P.earth[0]); grain(p, P.earth, 143, 0.4, 10, 34, 20, 12); }
    if (v === 'c') { for (let i = 0; i < 110; i++) set(p, 34 + Math.floor(hash2(144, i, 0) * 20), 6 + Math.floor(hash2(144, i, 1) * 16), P.grass[hash2(145, i, 0) < 0.5 ? 0 : 1]); }
    return p;
  },
  grama: (v) => {
    const p = blank(S, S, P.earth[1]);
    grain(p, P.earth, 151, 0.3);
    for (let i = 0; i < 520; i++) { // blades: 2–3 px tall strokes
      const x = Math.floor(hash2(152, i, 0) * S), y = Math.floor(hash2(152, i, 1) * S), c = pick(P.grass, hash2(152, i, 2));
      set(p, x, y, c); set(p, x, y - 1, c); if (hash2(152, i, 3) < 0.5) set(p, x + (hash2(152, i, 4) < 0.5 ? 1 : -1), y - 2, P.grass[Math.min(2, P.grass.indexOf(c) + 1)]);
    }
    if (v === 'b') { rect(p, 30, 30, 16, 10, P.earth[1]); grain(p, P.earth, 153, 0.4, 30, 30, 16, 10); } // bare patch
    if (v === 'c') { for (let i = 0; i < 60; i++) { const x = 6 + Math.floor(hash2(154, i, 0) * 16), y = 40 + Math.floor(hash2(154, i, 1) * 16); set(p, x, y, P.grass[2]); set(p, x, y - 1, P.grass[1]); } }
    return p;
  },
  forro: (v) => {
    // 32 px ceiling tiles (1 m) in a metal grid, perforated
    const p = blank(S, S, P.plaster[3]);
    for (let y = 2; y < S; y += 4) for (let x = 2; x < S; x += 4) if ((x % 32) > 2 && (y % 32) > 2) set(p, x, y, P.plaster[2]);
    for (const i of [0, 32]) { rect(p, i, 0, 2, S, P.plaster[1]); rect(p, 0, i, S, 2, P.plaster[1]); rect(p, i + 2, 0, 1, S, P.plaster[2]); rect(p, 0, i + 2, S, 1, P.plaster[2]); }
    if (v === 'b') shiftUnit(p, P.plaster, 35, 3, 29, 24, -1); // a tile hanging a little lower, in shadow
    if (v === 'c') { shiftUnit(p, P.plaster, 3, 35, 29, 16, -1); rect(p, 22, 50, 9, 13, P.shade[1]); } // a tile slipped out of its corner
    return p;
  },
};

export function drawSurface(id: SurfaceId, v: Variant): Pixels { return DRAW[id](v); }

const MAT: Record<MaterialId, () => Pixels> = {
  madeira: () => {
    const p = blank(S, S, P.wood[2]);
    for (let y = 0; y < S; y++) { const r = hash2(201, 0, y); if (r < 0.25) rect(p, 0, y, S, 1, P.wood[1]); else if (r > 0.85) rect(p, 0, y, S, 1, P.wood[3]); }
    grain(p, P.wood, 202, 0.15);
    for (const y of [0, 16, 32, 48]) rect(p, 0, y, S, 1, P.wood[0]); // board edges
    return p;
  },
  metal: () => {
    const p = blank(S, S, P.plaster[1]);
    grain(p, P.plaster, 211, 0.1);
    for (let i = 0; i < 6; i++) hairline(p, Math.floor(hash2(212, i, 0) * S), Math.floor(hash2(212, i, 1) * S), 10, 213 + i, P.plaster[2]); // scratches
    rect(p, 0, 0, S, 1, P.plaster[0]); rect(p, 0, 0, 1, S, P.plaster[0]);
    return p;
  },
  tecido: () => {
    const p = blank(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) set(p, x, y, (x + y) % 2 ? P.plaster[1] : P.plaster[0]);
    grain(p, P.plaster, 221, 0.08);
    return p;
  },
  cortica: () => {
    const p = blank(S, S, P.cork[0]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = hash2(231, x, y); if (r < 0.22) set(p, x, y, P.wood[3]); else if (r < 0.3) set(p, x, y, P.wood[2]); else if (r > 0.95) set(p, x, y, P.wood[4]); }
    return p;
  },
  papel: () => {
    const p = blank(S, S, P.plaster[4]);
    for (let y = 3; y < S; y += 4) rect(p, 0, y, S, 1, P.plaster[3]);
    grain(p, P.plaster, 241, 0.04);
    return p;
  },
};
export function drawMaterial(id: MaterialId): Pixels { return MAT[id](); }
