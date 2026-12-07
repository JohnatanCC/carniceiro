import { P } from './palette';
import { blank, put, hash2, type Pixels } from './pixels';
import { decalById, type DecalId } from '../render/textureSet';

/**
 * Wear decals: transparent PNGs laid over walls and floors (cracks, leaks, mould, stains, blood, torn paper).
 * They never wrap: a 1 px clear border keeps them from being cut at the edge.
 */
const inside = (p: Pixels, x: number, y: number) => x >= 1 && y >= 1 && x < p.w - 1 && y < p.h - 1;
const dot = (p: Pixels, x: number, y: number, rgb: number) => { if (inside(p, x, y)) put(p, x, y, rgb); };

/** A noisy blob: solid core, an edge ring, dithered spatter past the edge. */
function blob(p: Pixels, cx: number, cy: number, rx: number, ry: number, seed: number, core: number, edge: number, spatter = 0.5) {
  for (let y = Math.floor(cy - ry * 1.4); y <= cy + ry * 1.4; y++) for (let x = Math.floor(cx - rx * 1.4); x <= cx + rx * 1.4; x++) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (hash2(seed, x >> 1, y >> 1) - 0.5) * 0.6;
    if (d < 0.7) dot(p, x, y, core);
    else if (d < 1) dot(p, x, y, edge);
    else if (d < 1.5 && hash2(seed + 1, x, y) < (1.5 - d) * spatter) dot(p, x, y, edge);
  }
}
/** A crack: a 1–2 px wandering line with short branches and a light lip on one side. */
function crack(p: Pixels, x: number, y: number, len: number, seed: number, dx: number, dy: number, branches = true) {
  for (let i = 0; i < len; i++) {
    dot(p, x, y, P.shade[1]);
    if (hash2(seed, i, 1) < 0.45) dot(p, x + (dy ? 1 : 0), y + (dx ? 1 : 0), P.shade[0]);
    if (hash2(seed, i, 2) < 0.3) dot(p, x - (dy ? 1 : 0), y - (dx ? 1 : 0), P.stone[1]);
    if (branches && hash2(seed, i, 3) < 0.07) crack(p, x, y, 4 + Math.floor(hash2(seed, i, 4) * 6), seed + i * 7, dy ? (hash2(seed, i, 5) < 0.5 ? 1 : -1) : 0, dx ? (hash2(seed, i, 5) < 0.5 ? 1 : -1) : 0, false);
    const r = hash2(seed, i, 0);
    x += dx; y += dy;
    if (r < 0.3) { if (dx) y--; else x--; } else if (r > 0.7) { if (dx) y++; else x++; }
  }
}
/** A stain running down from the top: tear-shaped streaks (leaks) or rising from the bottom (mould). */
function streaks(p: Pixels, seed: number, colours: readonly number[], fromTop: boolean, density: number) {
  for (let x = 1; x < p.w - 1; x++) {
    const len = Math.floor(p.h * (0.25 + hash2(seed, x >> 2, 0) * 0.6));
    for (let k = 0; k < len; k++) {
      const y = fromTop ? 1 + k : p.h - 2 - k, fade = 1 - k / len;
      if (hash2(seed + 1, x, y) < density * fade) dot(p, x, y, colours[hash2(seed + 2, x, y) < 0.35 ? 0 : 1]);
    }
  }
}

const DRAW: Record<DecalId, (p: Pixels) => void> = {
  racha_p: (p) => { crack(p, 3, 9, 26, 301, 1, 0); crack(p, 14, 4, 24, 300, 0, 1); },
  racha_m: (p) => { crack(p, 2, 14, 60, 302, 1, 0); crack(p, 30, 4, 22, 303, 0, 1, false); },
  racha_g: (p) => { crack(p, 2, 30, 60, 304, 1, 0); crack(p, 22, 2, 58, 305, 0, 1); crack(p, 44, 10, 40, 306, 0, 1); },
  infiltra_1: (p) => { streaks(p, 311, P.leak, true, 0.9); blob(p, 16, 6, 13, 6, 312, P.leak[1], P.leak[0]); },
  infiltra_2: (p) => { streaks(p, 313, P.leak, true, 0.85); blob(p, 32, 7, 28, 7, 314, P.leak[1], P.leak[0]); },
  mofo_1: (p) => { streaks(p, 321, P.mould, false, 0.8); for (let i = 0; i < 16; i++) blob(p, 4 + hash2(322, i, 0) * 24, 18 + hash2(322, i, 1) * 10, 2, 2, 323 + i, P.mould[0], P.mould[1], 0.2); },
  mofo_2: (p) => { streaks(p, 324, P.mould, false, 0.8); for (let i = 0; i < 28; i++) blob(p, 4 + hash2(325, i, 0) * 56, 18 + hash2(325, i, 1) * 10, 2, 2, 326 + i, P.mould[0], P.mould[1], 0.2); },
  mancha_1: (p) => blob(p, 16, 16, 11, 9, 331, P.stone[0], P.shade[2]),
  mancha_2: (p) => { blob(p, 30, 32, 22, 17, 332, P.stone[0], P.shade[2]); blob(p, 46, 20, 9, 7, 333, P.shade[2], P.stone[0]); },
  mancha_3: (p) => { blob(p, 40, 32, 30, 20, 334, P.stone[0], P.shade[2]); blob(p, 88, 30, 26, 16, 335, P.stone[0], P.shade[2]); blob(p, 112, 40, 8, 6, 336, P.shade[2], P.stone[0]); },
  sangue_respingo: (p) => {
    blob(p, 16, 16, 7, 6, 341, P.blood[1], P.blood[0]);
    for (let i = 0; i < 22; i++) { const a = hash2(342, i, 0) * 6.283, r = 8 + hash2(342, i, 1) * 6; dot(p, Math.round(16 + Math.cos(a) * r), Math.round(16 + Math.sin(a) * r), hash2(342, i, 2) < 0.5 ? P.blood[0] : P.blood[1]); }
  },
  sangue_poca: (p) => { blob(p, 32, 32, 24, 20, 351, P.blood[0], P.blood[1]); blob(p, 26, 26, 6, 4, 352, P.blood[2], P.blood[0], 0); },
  sangue_arrasto: (p) => {
    for (let x = 2; x < p.w - 2; x++) for (let y = 6; y < 26; y++) {
      const fade = x / p.w, band = Math.abs(y - 16 - Math.sin(x / 9) * 2) / 9;
      if (hash2(361, x, y >> 1) < (1 - band) * (1.1 - fade)) dot(p, x, y, hash2(362, x, y) < 0.3 ? P.blood[0] : P.blood[1]);
    }
  },
  arrasto: (p) => {
    for (const off of [10, 21]) for (let x = 2; x < p.w - 2; x++) for (let y = off - 3; y < off + 3; y++) if (hash2(371 + off, x >> 1, y) < 0.75 - x / p.w * 0.5) dot(p, x, y, hash2(372, x, y) < 0.4 ? P.shade[2] : P.stone[0]);
  },
  papel: (p) => {
    for (let y = 4; y < 28; y++) for (let x = 6; x < 26; x++) {
      const torn = (y > 22 && hash2(381, x, 0) * 6 < y - 22) || (x > 22 && hash2(382, 0, y) * 4 < x - 22);
      if (!torn) dot(p, x, y, y % 3 === 0 && x > 8 && x < 22 ? P.plaster[2] : P.plaster[4]);
    }
    for (let x = 12; x < 20; x++) dot(p, x, 3, P.plaster[1]); // tape
    for (let y = 5; y < 26; y++) dot(p, 26, y, P.shade[2]); // shadow
  },
  goteira: (p) => { blob(p, 16, 16, 12, 11, 391, P.leak[0], P.leak[1]); blob(p, 16, 16, 7, 6, 392, P.leak[1], P.leak[0], 0); blob(p, 16, 16, 3, 3, 393, P.shade[2], P.leak[0], 0); },
};

export function drawDecal(id: DecalId): Pixels {
  const d = decalById(id)!, p = blank(d.w, d.h);
  DRAW[id](p);
  return p;
}
