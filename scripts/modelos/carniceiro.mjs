// Generates src/assets/modelos/carniceiro.bbmodel: the Carniceiro as a Blockbench project (three teachers' bodies,
// their many arms, and the six hands of the death scene), in a neutral rest pose, with two embedded textures
// (colour and glow). Once the model has been adjusted by hand in Blockbench THE FILE IS THE TRUTH: this script
// refuses to write over it without --force.
//   node scripts/modelos/carniceiro.mjs [--force]
import fs from 'fs'; import zlib from 'zlib'; import crypto from 'crypto';

const OUT = new URL('../../src/assets/modelos/carniceiro.bbmodel', import.meta.url);
if (fs.existsSync(OUT) && !process.argv.includes('--force')) {
  console.error('src/assets/modelos/carniceiro.bbmodel já existe; use --force para gerar por cima (apaga os ajustes feitos no Blockbench).');
  process.exit(1);
}

// ───────────── textures: 256×256, tiles of 32 px; `glow` is the emissive twin (black = no glow) ─────────────
const TW = 256, T = 32, COLS = TW / T, px = new Uint8Array(TW * TW * 4), glow = new Uint8Array(TW * TW * 4);
for (let i = 3; i < glow.length; i += 4) glow[i] = 255;
let seed = 11; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const TILE = {}; let nTiles = 0;
const clamp = (v) => Math.max(0, Math.min(255, v | 0)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));
const grain = (c, n) => { const d = (rnd() - 0.5) * n; return c.map((v) => v + d); };
/** paints a tile; fn(x, y) → colour, or { c, g } to also paint the glow texture */
const tile = (name, fn) => {
  const k = nTiles++; if (k >= COLS * COLS) throw new Error('textura cheia'); TILE[name] = [k % COLS, (k / COLS) | 0];
  const [tx, ty] = TILE[name];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const r = fn(x, y), c = Array.isArray(r) ? r : r.c, i = (tx * T + x + (ty * T + y) * TW) * 4;
    px[i] = clamp(c[0]); px[i + 1] = clamp(c[1]); px[i + 2] = clamp(c[2]); px[i + 3] = 255;
    if (!Array.isArray(r) && r.g) { glow[i] = clamp(r.g[0]); glow[i + 1] = clamp(r.g[1]); glow[i + 2] = clamp(r.g[2]); }
  }
};
const walks = (n, len, down) => { const set = new Set(); for (let k = 0; k < n; k++) { let x = rnd() * T, y = rnd() * T * (down ? 0.4 : 1); for (let s = 0; s < len; s++) { set.add((x | 0) + ',' + (y | 0)); x += down ? (rnd() - 0.5) * 0.8 : rnd() - 0.5 + 0.4; y += down ? 1 : (rnd() - 0.5) * 1.6; } } return set; };
const blot = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) + Math.sin(x * 1.7 + y) * 1.5 < r;
const SKIN = [198, 204, 216], DARK = [122, 128, 150], VEIN = [120, 128, 172], BLOOD = [108, 12, 14], HAIR = [18, 16, 22], BLACK = [12, 3, 5], TOOTH = [214, 204, 170];

tile('skin', () => grain(rnd() < 0.03 ? DARK : SKIN, 12));
{ const w = walks(7, 26); tile('skinVein', (x, y) => grain(w.has(x + ',' + y) ? VEIN : SKIN, 12)); }
tile('skinDark', (x, y) => grain(mix(DARK, [70, 60, 84], y % 8 < 2 ? 0.6 : 0), 12));
{ const b = blot(14, 18, 9), d = walks(5, 20, true); tile('skinBlood', (x, y) => (b(x, y) || d.has(x + ',' + y) ? grain(BLOOD, 22) : grain(SKIN, 12))); }
tile('bone', (x, y) => grain(mix([206, 196, 170], [120, 100, 90], y / 60), 12));
tile('hair', (x, y) => grain(mix(HAIR, [52, 46, 60], Math.sin(x * 2.1 + Math.sin(y * 0.15)) > 0.8 ? 1 : 0), 6));
tile('hairGrey', (x, y) => grain(mix([44, 42, 48], [120, 118, 124], Math.sin(x * 2.4 + Math.sin(y * 0.2)) > 0.6 ? 1 : 0), 8));
tile('mouth', (x, y) => grain(mix(BLACK, [96, 10, 14], (y - 18) / 20), 8));
tile('blood', () => grain(mix(BLOOD, [50, 4, 6], rnd() * 0.7), 22));
tile('nail', (x, y) => grain(mix([72, 60, 66], [26, 16, 20], y / 32), 10));
tile('teeth', (x, y) => grain(mix(TOOTH, [120, 80, 60], y / 40 + (x % 8 === 0 ? 0.5 : 0)), 10));
tile('belt', (x, y) => grain(y > 12 && y < 20 && x > 12 && x < 20 ? [150, 140, 96] : [30, 26, 26], 8));
tile('tie', (x, y) => grain(mix([92, 20, 26], [40, 8, 12], ((x + y) % 8 < 3 ? 0.7 : 0) + y / 90), 10));
{ const s = walks(5, 24, true); tile('metal', (x, y) => grain(mix([168, 172, 180], [70, 72, 82], (x % 16 < 2 ? 0.7 : 0) + (s.has(x + ',' + y) ? 0.6 : 0)), 14)); }
{ const b = blot(16, 22, 11), d = walks(6, 24, true); tile('metalBlood', (x, y) => (b(x, y) || d.has(x + ',' + y) ? grain(BLOOD, 24) : grain(mix([168, 172, 180], [84, 86, 96], x % 16 < 2 ? 0.7 : 0), 14))); }
tile('handle', (x, y) => grain(mix([26, 24, 30], [60, 56, 66], y % 6 < 1 ? 1 : 0), 8));
tile('handleYellow', (x, y) => grain(mix([196, 150, 30], [110, 80, 14], (y % 8 < 1 ? 1 : 0) + (rnd() < 0.08 ? 0.6 : 0)), 12));
/** one outfit: plain, bloodied, torn hem and the front panel */
const outfit = (c, base, fold, front) => {
  const cloth = (x, y) => grain(mix(base, fold, (Math.sin(x * 0.9 + Math.sin(y * 0.2) * 2) > 0.55 ? 0.8 : 0) + (rnd() < 0.05 ? 0.4 : 0)), 12);
  tile(`cloth_${c}`, cloth);
  { const b1 = blot(10, 12, 8), b2 = blot(24, 22, 5), d = walks(6, 22, true); tile(`clothBlood_${c}`, (x, y) => (b1(x, y) || b2(x, y) || d.has(x + ',' + y) ? grain(mix(BLOOD, [60, 6, 8], rnd() * 0.6), 20) : cloth(x, y))); }
  tile(`clothTorn_${c}`, (x, y) => (y > 20 + Math.sin(x * 1.3) * 5 + (x % 5 === 0 ? -8 : 0) ? grain(mix(fold, BLOOD, y > 27 ? 0.7 : 0.1), 16) : cloth(x, y)));
  const d = walks(5, 26, true), b = blot(15, 6, 7);
  tile(`front_${c}`, (x, y) => front(x, y, cloth, (bx, by) => b(bx, by) || d.has(bx + ',' + by)));
};
const badge = (x, y) => (x >= 21 && x <= 27 && y >= 12 && y <= 16 ? (y === 12 || x === 21 || x === 27 || y === 16 ? [40, 44, 60] : [230, 228, 220]) : null);
outfit('topo', [214, 208, 196], [158, 152, 142], (x, y, cloth, bloody) => {
  if (Math.abs(x - 15.5) < 6 - y * 0.8) return grain(SKIN, 10);
  if (Math.abs(Math.abs(x - 15.5) - (6.5 - y * 0.8)) < 1.3 && y < 8) return grain([158, 152, 142], 8);
  if (bloody(x, y)) return grain(BLOOD, 22);
  if (Math.abs(x - 15.5) < 1 && y > 9 && y % 6 < 2) return [60, 58, 62];
  return badge(x, y) ?? cloth(x, y);
});
outfit('esq', [150, 164, 182], [96, 108, 128], (x, y, cloth, bloody) => {                       // the man: blue-grey shirt, tie
  if (Math.abs(x - 15.5) < 2.2 - (y > 26 ? (y - 26) * 0.5 : 0) + (y < 4 ? 1 : 0)) return grain(mix([92, 20, 26], [40, 8, 12], (x + y) % 8 < 3 ? 0.7 : 0), 10);
  if (Math.abs(Math.abs(x - 15.5) - (7 - y * 1.1)) < 1.6 && y < 6) return grain([200, 208, 220], 8);
  if (bloody(x + 6, y - 4)) return grain(BLOOD, 22);
  if (x >= 5 && x <= 10 && y >= 12 && y <= 18) return y === 12 || x === 5 || x === 10 ? [70, 80, 100] : cloth(x, y); // pocket
  return cloth(x, y);
});
outfit('dir', [96, 104, 82], [58, 64, 52], (x, y, cloth, bloody) => {                            // the woman with the bun: moss cardigan
  if (Math.abs(x - 15.5) < 5 - y * 0.12 && y < 30) return bloody(x, y + 2) ? grain(BLOOD, 22) : grain(mix([206, 200, 188], [150, 144, 134], x % 4 === 0 ? 0.5 : 0), 10);
  if (Math.abs(Math.abs(x - 15.5) - (5.5 - y * 0.12)) < 1 && y % 7 < 2) return [28, 26, 24];     // buttons
  return badge(x - 3, y - 2) ?? cloth(x, y);
});
/** a face (32×32): eye sockets, red irises that glow, veins, tears of blood, the torn upper lip */
const face = (c, o) => {
  const veins = new Set(), tears = new Set(), eyes = [[9, 13], [22, 13]];
  eyes.forEach(([ex, ey], n) => {
    for (let k = 0; k < 7; k++) { let a = rnd() * 6.28, x = ex + Math.cos(a) * 4, y = ey + Math.sin(a) * 3; for (let s = 0; s < 5 + rnd() * 4; s++) { veins.add((x | 0) + ',' + (y | 0)); a += (rnd() - 0.5) * 1.2; x += Math.cos(a); y += Math.sin(a) * 0.8; } }
    for (const off of n === o.missing ? [-2, -1, 0, 1, 2] : [-2, 0, 2]) { let x = ex + off; for (let y = ey + 2; y < (off ? 22 + rnd() * 6 : 32); y++) { tears.add((x | 0) + ',' + y); x += (rnd() - 0.5) * 0.7; } }
  });
  tile(`face_${c}`, (x, y) => {
    const eye = (ex, ey) => ((x - ex) / 4.3) ** 2 + ((y - ey) / 3.2) ** 2;
    const n = x < 16 ? 0 : 1, [ex, ey] = eyes[n], e = eye(ex, ey);
    if (o.glasses && Math.abs(e - 2.1) < 0.45 && y < 19) return [22, 20, 26];                                          // the rim
    if (o.glasses && y >= 12 && y <= 13 && x >= 14 && x <= 17) return [22, 20, 26];                                    // the bridge
    if (e < 1) {
      if (n === o.missing) return e < 0.7 ? [8, 2, 4] : grain(BLOOD, 16);
      const d = Math.hypot(x - ex, y - 13.3);
      if (d < 0.8) return { c: [255, 190, 150], g: [255, 120, 90] };
      if (d < 2) return { c: [226, 24, 18], g: [255, 40, 30] };
      return e < 0.55 ? [16, 6, 12] : [44, 22, 36];
    }
    if (o.glasses && n === 1 && e < 1.9 && (x + y) % 5 === 0) return [210, 220, 230];                                  // the cracked lens
    if (tears.has(x + ',' + y)) return grain(BLOOD, 18);
    if (y >= 28 && x >= 6 && x <= 25) return y === 28 && (x + (x >> 2)) % 3 === 0 ? grain(BLOOD, 10) : BLACK;
    if (y < o.hairline(x)) return grain(o.hair, 6);
    if (veins.has(x + ',' + y)) return grain([104, 88, 140], 12);
    if (e < 1.9) return grain(mix([84, 70, 100], SKIN, (e - 1) / 0.9), 10);
    if (y >= 8 && y <= (o.brow ?? 9) && Math.abs(Math.abs(x - 15.5) - 6.5) < 4.5) return grain(o.brow ? HAIR : DARK, 8);
    if (Math.abs(x - 15.5) < 2 && y >= 20 && y <= 22) return grain(Math.abs(x - 15.5) > 0.8 ? [40, 26, 36] : DARK, 6);
    if (o.stubble && y > 21 && (x * 7 + y * 3) % 4 === 0) return grain([110, 112, 128], 10);
    if (y > 22 && Math.abs(x - 15.5) > 9) return grain(mix(SKIN, DARK, 0.5), 10);
    return grain(SKIN, 10);
  });
  tile(`jaw_${c}`, (x, y) => (y > 18 + Math.sin(x) * 3 && Math.abs(x - 15.5) < 7 ? grain(BLOOD, 20) : tears.has(x + ',' + (y + 8)) ? grain(BLOOD, 18) : o.stubble && (x * 7 + y * 3) % 4 === 0 ? grain([110, 112, 128], 10) : grain(mix(SKIN, DARK, y / 70), 10)));
  const w = walks(4, 18);
  tile(`cheek_${c}`, (x, y) => grain(x > (o.sideHair ?? 22) ? mix(SKIN, o.hair, (x - (o.sideHair ?? 22)) / 8) : w.has(x + ',' + y) ? VEIN : mix(SKIN, DARK, y > 20 ? 0.35 : 0), 12));
};
face('topo', { hair: HAIR, hairline: (x) => 4 + Math.sin(x * 0.9) * 2, missing: -1 });
face('esq', { hair: [44, 42, 48], hairline: (x) => 3 + (Math.abs(x - 15.5) > 9 ? 2 : 0), missing: -1, glasses: true, stubble: true, brow: 10, sideHair: 26 });
face('dir', { hair: [44, 42, 48], hairline: (x) => 5 - Math.abs(x - 15.5) * 0.12, missing: 0, sideHair: 24 });

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const png = (data) => {
  const raw = Buffer.alloc((TW * 4 + 1) * TW); for (let y = 0; y < TW; y++) Buffer.from(data.buffer, y * TW * 4, TW * 4).copy(raw, y * (TW * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(TW, 0); ihdr.writeUInt32BE(TW, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};

// ───────────── model: 16 units = 1 m; the front is north (−z); 8 px of texture per unit ─────────────
const elements = [], id = () => crypto.randomUUID(), r2 = (v) => Math.round(v * 1000) / 1000;
const bone = (name, origin, rotation = [0, 0, 0]) => ({ name, origin: origin.map(r2), rotation, color: 0, uuid: id(), export: true, mirror_uv: false, isOpen: false, locked: false, visibility: true, autouv: 0, children: [] });
const sub = (parent, name, origin, rotation) => { const b = bone(name, origin, rotation); parent.children.push(b); return b; };
const uvOf = (t, w, h) => {
  const whole = t.endsWith('!'), key = whole ? t.slice(0, -1) : t; if (!TILE[key]) throw new Error('ladrilho? ' + key);
  const [tx, ty] = TILE[key]; if (whole) return [tx * T, ty * T, tx * T + T, ty * T + T];
  const pw = Math.max(1, Math.min(T, Math.round(w * 8))), ph = Math.max(1, Math.min(T, Math.round(h * 8)));
  const ox = Math.floor(rnd() * (T + 1 - pw)), oy = Math.floor(rnd() * (T + 1 - ph));
  return [tx * T + ox, ty * T + oy, tx * T + ox + pw, ty * T + oy + ph];
};
/** a cube: one tile for every face; over = { north: 'face_topo!' } swaps a face ('!' = the whole tile) */
const cube = (parent, name, from, to, t, over = {}) => {
  from = from.map(r2); to = to.map(r2);
  const [dx, dy, dz] = [0, 1, 2].map((k) => to[k] - from[k]);
  const dims = { north: [dx, dy], south: [dx, dy], east: [dz, dy], west: [dz, dy], up: [dx, dz], down: [dx, dz] }, faces = {};
  for (const f in dims) faces[f] = { uv: uvOf(over[f] ?? t, ...dims[f]), texture: 0 };
  const el = { name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from, to, autouv: 0, color: 0, origin: [...parent.origin], faces, type: 'cube', uuid: id() };
  elements.push(el); parent.children.push(el.uuid);
};
/** a frame: local (body) coordinates → model units, around (bx, by) at scale s */
const frame = (bx, by, s) => {
  const pt = (x, y, z) => [bx + x * s, by + y * s, z * s];
  /** a box centred on x and z: [cx, y0, cz], width, height, depth */
  const box = (parent, name, [cx, y0, cz], w, h, d, t, over) => cube(parent, name, pt(cx - w / 2, y0, cz - d / 2), pt(cx + w / 2, y0 + h, cz + d / 2), t, over);
  return { pt, box, s };
};

/** an arm hanging from a shoulder at local (sx, sy, sz); L stretches it; sd = which side the thumb is on */
function braco(F, parent, tag, [sx, sy, sz], rot, L, sd, sleeve, skin = 'skin') {
  const { pt, box } = F, up = 5.0 * L, lo = 5.3 * L, th = 0.75 + 0.25 / L;
  const ombro = sub(parent, `ombro_${tag}`, pt(sx, sy, sz), rot);
  if (sleeve) { box(ombro, `ombro_${tag}`, [sx, sy - 0.6, sz], 1.5, 1.3, 1.5, sleeve); box(ombro, `manga_${tag}`, [sx, sy - 2.5, sz], 1.35, 1.9, 1.4, sleeve.replace('cloth_', 'clothTorn_').replace('clothBlood_', 'clothTorn_')); }
  else box(ombro, `ombro_${tag}`, [sx, sy - 0.5, sz], 1.2, 1.1, 1.2, 'skinDark');
  box(ombro, `braco_cima_${tag}`, [sx, sy - up * 0.55, sz], 1.05 * th, up * 0.55, 1.05 * th, 'skinVein');
  box(ombro, `braco_baixo_${tag}`, [sx, sy - up, sz], 0.9 * th, up * 0.45, 0.9 * th, skin);
  const ey = sy - up, cot = sub(ombro, `cotovelo_${tag}`, pt(sx, ey, sz), [6, 0, 0]);
  box(cot, `cotovelo_${tag}`, [sx, ey - 0.4, sz + 0.1], 1.0 * th, 0.8, 1.0 * th, 'skinDark');
  box(cot, `antebraco_cima_${tag}`, [sx, ey - lo * 0.5, sz], 0.85 * th, lo * 0.5, 0.85 * th, 'skinVein');
  box(cot, `antebraco_baixo_${tag}`, [sx, ey - lo, sz], 0.7 * th, lo * 0.5, 0.7 * th, rnd() < 0.4 ? 'skinBlood' : skin);
  const wy = ey - lo, mao = sub(cot, `mao_${tag}`, pt(sx, wy, sz), [0, 0, 0]);
  box(mao, `pulso_${tag}`, [sx, wy - 0.4, sz], 0.8, 0.4, 0.5, 'skinDark');
  box(mao, `palma_${tag}`, [sx, wy - 1.6, sz], 1.25, 1.2, 0.5, skin, { north: 'blood', down: 'skinDark' });
  for (let k = 0; k < 4; k++) {
    const fx = sx + (k - 1.5) * 0.31 * sd, len = [0.85, 1.0, 0.95, 0.75][k] * (0.9 + 0.2 * L); let b = mao, y = wy - 1.6;
    for (let j = 0; j < 3; j++) {
      b = sub(b, `dedo_${tag}_${k + 1}_${j + 1}`, pt(fx, y, sz), j ? [-7, 0, 0] : [-5, 0, (k - 1.5) * 4 * sd]);
      const w = 0.26 - j * 0.04; box(b, `dedo_${tag}_${k + 1}_${j + 1}`, [fx, y - len, sz], w, len, w, j === 2 ? 'skinDark' : skin, j === 2 ? { down: 'nail', north: 'nail' } : {});
      y -= len;
    }
  }
  const tx = sx - sd * 0.6; let b = sub(mao, `polegar_${tag}_1`, pt(tx, wy - 0.7, sz - 0.1), [-12, 0, -sd * 35]), y = wy - 0.7;
  for (let j = 0; j < 2; j++) { if (j) b = sub(b, `polegar_${tag}_2`, pt(tx, y, sz - 0.1), [-10, 0, 0]); box(b, `polegar_${tag}_${j + 1}`, [tx, y - 0.8, sz - 0.1], 0.3 - j * 0.05, 0.8, 0.3 - j * 0.05, j ? 'skinDark' : skin, j ? { down: 'nail' } : {}); y -= 0.8; }
}
/** a strand or strip in two links: `name` and its child `name_ponta` */
function fita(F, parent, name, [x, y, z], w, d, len, rot, t, tTip = t) {
  const a = sub(parent, name, F.pt(x, y, z), rot); F.box(a, name + '_a', [x, y - len * 0.5, z], w, len * 0.5, d, t);
  const b = sub(a, name + '_ponta', F.pt(x, y - len * 0.5, z), [0, 0, 0]); F.box(b, name + '_b', [x, y - len, z], w * 0.75, len * 0.5, d * 0.8, tTip);
}

const base = bone('base', [0, 0, 0]); base.isOpen = true;

function corpo(c, F, rot, o) {
  const { pt, box } = F, cl = `cloth_${c}`, bl = `clothBlood_${c}`, torn = `clothTorn_${c}`;
  const tronco = sub(base, `tronco_${c}`, pt(0, 0, 0), rot);
  box(tronco, `cintura_${c}`, [0, 0, 0], 4.6, 1.6, 2.8, o.belt ? 'belt' : cl, o.belt ? {} : { north: bl });
  box(tronco, `cintura_cima_${c}`, [0, 1.6, 0], 4.0, 1.4, 2.5, cl);
  box(tronco, `barriga_${c}`, [0, 3, -0.05], 3.7, 1.6, 2.3, cl, { north: bl });
  box(tronco, `barriga_cima_${c}`, [0, 4.6, 0], 4.0, 1.4, 2.5, cl);
  if (o.hip) { box(tronco, `rasgo_pele_${c}`, [-1.75, 2.2, -0.6], 0.5, 2.6, 1.3, 'skinVein'); box(tronco, `rasgo_osso_${c}`, [-2.1, 1.2, -0.5], 0.5, 1.0, 0.9, 'bone'); }
  o.tiras.forEach(([x, w, l, z], i) => fita(F, tronco, `tira_${c}_${i + 1}`, [x + w / 2, 0, z], w, 0.2, l, [z < 0 ? 4 : z > 0 ? -4 : 0, 0, 0], i % 2 ? bl : cl, torn));

  const peito = sub(tronco, `peito_${c}`, pt(0, 6, 0), [0, 0, 0]);
  box(peito, `costelas_baixo_${c}`, [0, 6, 0], 4.4, 1.3, 2.8, cl);
  box(peito, `peito_${c}`, [0, 7.3, -0.05], 5.2, 2.2, 3.1, cl, { north: `front_${c}!` });
  box(peito, `ombros_${c}`, [0, 9.5, 0.05], 5.8, 0.8, 2.7, cl, { up: bl });
  if (o.ribs) {
    box(peito, `peito_aberto_${c}`, [1.55, 6.3, -1.45], 1.9, 3.0, 0.5, 'skinDark');
    [6.4, 7.0, 7.6, 8.2, 8.8].forEach((y, i) => box(peito, `costela_${c}_${i + 1}`, [1.55 + i * 0.04, y, -1.72], 2.0 - i * 0.12, 0.28, 0.22, 'bone'));
  }
  if (o.tie) fita(F, peito, `tira_${c}_gravata`, [0, 9.3, -1.75], 0.9, 0.15, 5.5, [3, 0, 4], 'tie');
  if (o.spine) [6.3, 7.1, 7.9, 8.7, 9.5].forEach((y, i) => box(peito, `espinha_${c}_${i + 1}`, [0, y, 1.62], 0.7, 0.55, 0.45, 'bone'));
  else [6.3, 7.1, 7.9, 8.7, 9.5].forEach((y, i) => box(peito, `vertebra_${c}_${i + 1}`, [0, y, 1.6], 0.5, 0.5, 0.3, 'skinDark'));
  [-1, 1].forEach((s) => { const n = s > 0 ? 'e' : 'd'; box(peito, `clavicula_${c}_${n}`, [s * 1.5, 9.75, -1.5], 2.2, 0.3, 0.35, 'skin'); box(peito, `omoplata_${c}_${n}`, [s * 1.6, 7.6, 1.55], 1.5, 1.9, 0.3, cl); });

  const pescoco = sub(peito, `pescoco_${c}`, pt(0, 10, 0), o.neck);
  box(pescoco, `pescoco_base_${c}`, [0, 10, 0], 1.9, 0.9, 1.8, 'skinVein');
  box(pescoco, `pescoco_${c}`, [0, 10.9, 0], 1.5, 1.7, 1.5, o.neckBlood ? 'skinBlood' : 'skin');
  [-1, 1].forEach((s) => box(pescoco, `tendao_${c}_${s > 0 ? 'e' : 'd'}`, [s * 0.55, 10.2, -0.7], 0.3, 2.2, 0.3, 'skinDark'));

  const hair = o.hair, cabeca = sub(pescoco, `cabeca_${c}`, pt(0, 12.4, 0.3), o.head);
  box(cabeca, `cranio_${c}`, [0, 12.6, 0], 3.5, 3.0, 3.6, 'skin', { north: `face_${c}!`, east: `cheek_${c}!`, west: `cheek_${c}!`, south: hair, up: hair });
  box(cabeca, `cranio_topo_${c}`, [0, 15.6, 0.05], 3.1, 0.5, 3.2, hair); box(cabeca, `nuca_${c}`, [0, 12.9, 1.85], 2.9, 2.4, 0.4, hair);
  box(cabeca, `testa_${c}`, [0, 14.95, -1.85], 2.9, 0.35, 0.25, 'skinDark'); box(cabeca, `nariz_${c}`, [0, 13.55, -1.95], 0.5, 0.95, 0.4, 'skin', { down: 'mouth' });
  [-1, 1].forEach((s) => { const n = s > 0 ? 'e' : 'd'; box(cabeca, `maca_${c}_${n}`, [s * 1.25, 13.35, -1.85], 0.8, 0.45, 0.25, 'skin'); box(cabeca, `orelha_${c}_${n}`, [s * 1.82, 13.6, 0.1], 0.2, 0.9, 0.5, 'skinDark'); });
  box(cabeca, `boca_dentro_${c}`, [0, 11.3, -0.75], 2.5, 1.4, 2.0, 'mouth');
  [-1.05, -0.63, -0.21, 0.21, 0.63, 1.05].forEach((x, i) => box(cabeca, `dente_cima_${c}_${i + 1}`, [x, 12.25 - (i % 2) * 0.08, -1.62], 0.3, 0.36 + (i % 3) * 0.06, 0.2, 'teeth'));
  const queixo = sub(cabeca, `queixo_${c}`, pt(0, 12.6, 0.6), [0, 0, 0]);
  box(queixo, `queixo_${c}`, [0, 11.5, -0.75], 2.9, 1.1, 2.3, 'skin', { north: `jaw_${c}!`, up: 'mouth' });
  box(queixo, `queixo_ponta_${c}`, [0, 11.15, -1.3], 1.7, 0.4, 1.1, 'skin', { north: 'blood' });
  box(queixo, `lingua_${c}`, [0.15, 12.3, -0.8], 0.9, 0.22, 1.5, 'blood');
  [-0.95, -0.55, -0.15, 0.25, 0.9].forEach((x, i) => box(queixo, `dente_baixo_${c}_${i + 1}`, [x, 12.2, -1.6], 0.28, 0.3 + (i % 2) * 0.1, 0.2, 'teeth'));

  const m = (name, xz, w, d, len, r) => fita(F, cabeca, `mecha_${c}_${name}`, [xz[0], 15.9, xz[1]], w, d, len, r, hair);
  if (o.style === 'longo') {
    [-1.5, -0.75, 0, 0.75, 1.5].forEach((x, i) => m(`costas_${i + 1}`, [x, 2.05], 0.75, 0.35, 8 + ((i * 37) % 5) * 0.7, [3, 0, (i - 2) * 2]));
    [[-0.9, 7.5], [-0.1, 9.5], [0.7, 6.5], [1.4, 8.5]].forEach(([z, l], i) => { m(`e_${i + 1}`, [1.9, z], 0.35, 0.7, l, [0, 0, 5]); m(`d_${i + 1}`, [-1.9, z], 0.35, 0.7, l + 1.2 - i * 0.6, [0, 0, -4]); });
    [[-1.55, 4.6, 0.55], [-0.95, 2.2, 0.4], [0.55, 1.4, 0.35], [1.25, 5.8, 0.6], [1.7, 3.4, 0.3]].forEach(([x, l, w], i) => m(`frente_${i + 1}`, [x, -1.95], w, 0.22, l, [-3, 0, (i - 2) * -3]));
  } else if (o.style === 'curto') {
    [-1, 1].forEach((s) => box(cabeca, `costeleta_${c}_${s > 0 ? 'e' : 'd'}`, [s * 1.82, 14.2, 0.6], 0.2, 1.4, 2.2, hair));
    m('frente_1', [-0.9, -1.95], 0.8, 0.22, 1.6, [-4, 0, 6]); m('frente_2', [0.8, -1.95], 0.5, 0.22, 1.0, [-4, 0, -8]);
  } else {                                                                                       // the bun, half undone
    box(cabeca, `coque_${c}`, [0.3, 15.2, 2.3], 1.7, 1.6, 1.4, hair); box(cabeca, `coque_laco_${c}`, [0.3, 15.5, 1.75], 1.9, 0.35, 0.35, 'handle');
    [[-1.9, 0.6, 5.5, -5], [1.9, 1.0, 7.5, 6], [-0.9, 2.1, 6.5, 0], [1.1, 2.1, 4.5, 2]].forEach(([x, z, l, rz], i) => m(`solta_${i + 1}`, [x, z], 0.35, 0.4, l, [2, 0, rz]));
    m('frente_1', [1.3, -1.95], 0.45, 0.22, 3.8, [-3, 0, -5]);
  }
  o.bracos.forEach(([p, r, L, sleeve], k) => braco(F, peito, `${c}_${k + 1}`, p, r, L, Math.sign(p[0]) || 1, sleeve && (k % 2 ? bl : cl), k > 1 ? 'skinVein' : 'skin'));
}

// the top body: the teacher of the draft, upright, arms down
corpo('topo', frame(0, 19, 1), [0, 0, 0], {
  style: 'longo', hair: 'hair', hip: true, ribs: true, neck: [0, 0, 6], head: [0, 0, 0],
  tiras: [[-2.3, 0.9, 5.5, -1.5], [-1.3, 1.1, 8, -1.5], [-0.1, 0.8, 4.2, -1.5], [0.8, 1.0, 7, -1.5], [1.7, 0.6, 5, -1.5], [-2.2, 1.2, 7, 1.5], [-0.8, 0.9, 5, 1.5], [0.3, 1.1, 8.5, 1.5], [1.5, 0.7, 6, 1.5], [-2.4, 0.2, 6, 0], [2.2, 0.2, 6, 0]],
  bracos: [[[3.35, 9.5, 0], [4, 0, 6], 1, true], [[-3.35, 9.5, 0], [4, 0, -6], 1, true]],
});
// the side bodies lean out and forward; five arms each: two shoulders, one from the ribs, one from the back, one from the collar
const lado = (c, m, o) => corpo(c, frame(m * 5.0, 13.5, 0.92), [-22, 0, -46 * m], {
  ...o,
  bracos: [
    [[3.35 * m, 9.5, 0], [10, 0, 12 * m], 1.25, true], [[-3.35 * m, 9.5, 0], [25, 0, -6 * m], 1.0, true],
    [[2.6 * m, 6.6, 0.4], [-5, 0, 38 * m], 1.45, false], [[0.8 * m, 8.2, 1.6], [-35, 0, 15 * m], 1.3, false], [[1.8 * m, 10.1, -0.7], [40, 0, 25 * m], 0.85, false],
  ],
});
lado('esq', 1, { style: 'curto', hair: 'hairGrey', belt: true, tie: true, neck: [0, 30, 38], head: [8, 0, 0], neckBlood: true, tiras: [[-2.0, 1.3, 3.5, -1.45], [0.6, 1.4, 4.5, -1.45], [-1.6, 1.5, 4, 1.45], [0.5, 1.2, 3, 1.45]] });
lado('dir', -1, { style: 'coque', hair: 'hairGrey', spine: true, neck: [10, -28, -26], head: [0, -10, 0], tiras: [[-2.2, 1.0, 5, -1.45], [-0.6, 1.2, 6.5, -1.45], [1.0, 1.1, 4, -1.45], [-1.5, 1.4, 6, 1.45], [0.6, 1.3, 5, 1.45]] });

// the six hands of the death scene: thin long arms out of the goo, each closed on a tool. Built hanging (like every
// arm) and turned up by the rest rotation of `morte_j`; the game keeps them shrunk to nothing outside the scene.
const TOOLS = ['tesoura', 'tesoura', 'tesoura', 'estilete', 'estilete', 'faca'];
TOOLS.forEach((tool, j) => {
  const n = j + 1, F = frame(0, 0, 1), { box } = F, sx = [-4.2, 0.4, 4.4, -2.2, 2.4, -0.2][j], sz = [-2.2, -3.4, -2.0, -3.0, -3.1, -1.6][j], sy = 10;
  const a = sub(base, `morte_${n}`, [sx, sy, sz], [158 + (j % 3) * 7, 0, [-14, 3, 15, -6, 8, 0][j]]);
  box(a, `morte_braco_${n}`, [sx, sy - 8.5, sz], 0.7, 8.5, 0.7, j % 2 ? 'skinVein' : 'skinDark');
  const cot = sub(a, `morte_cotovelo_${n}`, [sx, sy - 8.5, sz], [14, 0, 0]);
  box(cot, `morte_cotovelo_${n}`, [sx, sy - 8.9, sz], 0.85, 0.8, 0.85, 'skinDark'); box(cot, `morte_antebraco_${n}`, [sx, sy - 17.5, sz], 0.6, 8.7, 0.6, j % 3 ? 'skin' : 'skinBlood');
  const hy = sy - 17.5, mao = sub(cot, `morte_mao_${n}`, [sx, hy, sz], [0, 0, 0]);
  box(mao, `morte_pulso_${n}`, [sx, hy - 0.4, sz], 0.75, 0.4, 0.5, 'skinDark'); box(mao, `morte_punho_${n}`, [sx, hy - 1.7, sz], 1.2, 1.3, 1.0, 'skin', { north: 'skinBlood' });
  [-0.42, -0.14, 0.14, 0.42].forEach((x, k) => box(mao, `morte_dedo_${n}_${k + 1}`, [sx + x, hy - 1.75, sz - 0.5], 0.24, 1.2, 0.3, 'skinDark', { down: 'nail' }));
  const ty = hy - 1.1, f = sub(mao, `morte_ferramenta_${n}`, [sx, ty, sz], [0, 0, 0]);
  if (tool === 'tesoura') {
    box(f, `tesoura_${n}_anel_a`, [sx - 0.5, ty + 0.2, sz], 0.9, 1.1, 0.25, 'handle'); box(f, `tesoura_${n}_lamina_a`, [sx - 0.15, ty - 5.2, sz], 0.5, 5.4, 0.12, j ? 'metal' : 'metalBlood', { down: 'metalBlood' });
    box(f, `tesoura_${n}_ponta_a`, [sx - 0.1, ty - 6.0, sz], 0.26, 0.8, 0.12, 'metalBlood'); box(f, `tesoura_${n}_pino`, [sx, ty - 0.55, sz - 0.1], 0.3, 0.3, 0.3, 'handle');
    const l = sub(f, `morte_lamina_${n}`, [sx, ty - 0.4, sz + 0.14], [0, 0, 0]);
    box(l, `tesoura_${n}_anel_b`, [sx + 0.5, ty + 0.2, sz + 0.14], 0.9, 1.1, 0.25, 'handle'); box(l, `tesoura_${n}_lamina_b`, [sx + 0.15, ty - 5.2, sz + 0.14], 0.5, 5.4, 0.12, 'metal', { down: 'metalBlood' });
    box(l, `tesoura_${n}_ponta_b`, [sx + 0.1, ty - 6.0, sz + 0.14], 0.26, 0.8, 0.12, 'metalBlood');
  } else if (tool === 'estilete') {
    box(f, `estilete_${n}_cabo`, [sx, ty - 1.4, sz], 0.7, 3.2, 0.35, 'handleYellow'); box(f, `estilete_${n}_trava`, [sx, ty - 0.2, sz - 0.22], 0.4, 0.5, 0.15, 'handle');
    box(f, `estilete_${n}_lamina`, [sx + 0.05, ty - 3.6, sz], 0.5, 2.2, 0.08, 'metal'); box(f, `estilete_${n}_ponta`, [sx + 0.17, ty - 4.3, sz], 0.26, 0.7, 0.08, 'metalBlood');
  } else {
    box(f, `faca_${n}_cabo`, [sx, ty - 0.6, sz], 0.6, 2.6, 0.45, 'handle'); box(f, `faca_${n}_guarda`, [sx, ty - 0.85, sz], 1.0, 0.25, 0.5, 'metal');
    box(f, `faca_${n}_lamina`, [sx + 0.1, ty - 6.0, sz], 0.9, 5.2, 0.1, 'metalBlood'); box(f, `faca_${n}_meio`, [sx + 0.2, ty - 7.0, sz], 0.6, 1.0, 0.1, 'metal'); box(f, `faca_${n}_ponta`, [sx + 0.3, ty - 7.7, sz], 0.3, 0.7, 0.1, 'metalBlood');
  }
});

const count = (n) => 1 + n.children.reduce((s, c) => s + (typeof c === 'string' ? 0 : count(c)), 0);
const tex = (name, i, data) => ({ path: '', name, folder: '', namespace: '', id: String(i), width: TW, height: TW, uv_width: TW, uv_height: TW, particle: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false, uuid: id(), source: 'data:image/png;base64,' + png(data).toString('base64') });
const model = {
  meta: { format_version: '4.10', model_format: 'free', box_uv: false },
  name: 'carniceiro', model_identifier: '', visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
  resolution: { width: TW, height: TW }, elements, outliner: [base],
  textures: [tex('carniceiro.png', 0, px), tex('carniceiro_brilho.png', 1, glow)],
};
fs.mkdirSync(new URL('./', OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(model));
console.log(`carniceiro.bbmodel: ${elements.length} cubos, ${count(base)} ossos, ${nTiles} ladrilhos`);
