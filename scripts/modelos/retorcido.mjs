// Generates src/assets/modelos/retorcido.bbmodel: the Retorcido as a Blockbench project (a thin bent body with limbs
// too long, the trunk bound with dark straps, and a scythe blade growing out of the neck where the head should be),
// standing straight in a neutral rest pose, with one embedded texture. Once the model has been adjusted by hand in
// Blockbench THE FILE IS THE TRUTH: this script refuses to write over it without --force.
//   node scripts/modelos/retorcido.mjs [--force]
// With --lamina it writes lamina-mortal.bbmodel instead: the Lâmina Mortal, the same body in a darker, bloodier skin
// with a long blade in place of each hand (no fingers; `garra_esq` / `garra_dir` mark the blades' tips).
//   node scripts/modelos/retorcido.mjs --lamina [--force]
import fs from 'fs'; import zlib from 'zlib'; import crypto from 'crypto';

const LAMINA = process.argv.includes('--lamina'), NAME = LAMINA ? 'lamina-mortal' : 'retorcido';
const OUT = new URL(`../../src/assets/modelos/${NAME}.bbmodel`, import.meta.url);
if (fs.existsSync(OUT) && !process.argv.includes('--force')) {
  console.error(`src/assets/modelos/${NAME}.bbmodel já existe; use --force para gerar por cima (apaga os ajustes feitos no Blockbench).`);
  process.exit(1);
}

// ───────────── texture: 128×128, tiles of 32 px ─────────────
const TW = 128, T = 32, COLS = TW / T, px = new Uint8Array(TW * TW * 4);
let seed = 23; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const TILE = {}; let nTiles = 0;
const clamp = (v) => Math.max(0, Math.min(255, v | 0)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));
const grain = (c, n) => { const d = (rnd() - 0.5) * n; return c.map((v) => v + d); };
const tile = (name, fn) => {
  const k = nTiles++; if (k >= COLS * COLS) throw new Error('textura cheia'); TILE[name] = [k % COLS, (k / COLS) | 0];
  const [tx, ty] = TILE[name];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = fn(x, y), i = (tx * T + x + (ty * T + y) * TW) * 4; px[i] = clamp(c[0]); px[i + 1] = clamp(c[1]); px[i + 2] = clamp(c[2]); px[i + 3] = 255; }
};
const walks = (n, len, down) => { const set = new Set(); for (let k = 0; k < n; k++) { let x = rnd() * T, y = rnd() * T * (down ? 0.4 : 1); for (let s = 0; s < len; s++) { set.add((x | 0) + ',' + (y | 0)); x += down ? (rnd() - 0.5) * 0.8 : rnd() - 0.5 + 0.4; y += down ? 1 : (rnd() - 0.5) * 1.6; } } return set; };
const blot = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) + Math.sin(x * 1.7 + y) * 1.5 < r;
const SKIN = LAMINA ? [98, 96, 104] : [134, 124, 116], DARK = LAMINA ? [56, 52, 58] : [84, 76, 74], VEIN = LAMINA ? [112, 40, 48] : [92, 84, 108], BLOOD = [104, 14, 14], FLESH = [150, 44, 40], STEEL = [150, 154, 160], RUST = [104, 62, 40], STRAP = LAMINA ? [58, 14, 14] : [30, 26, 24];

tile('skin', () => grain(rnd() < 0.05 ? DARK : SKIN, 14));
{ const w = walks(7, 26); tile('skinVein', (x, y) => grain(w.has(x + ',' + y) ? VEIN : SKIN, 14)); }
tile('skinDark', (x, y) => grain(mix(DARK, [54, 48, 50], y % 8 < 2 ? 0.6 : 0), 12));
{ const b = blot(14, 18, 9), d = walks(5, 20, true); tile('skinBlood', (x, y) => (b(x, y) || d.has(x + ',' + y) ? grain(BLOOD, 22) : grain(SKIN, 14))); }
tile('rib', (x, y) => grain(mix([164, 152, 138], DARK, Math.abs(y % 8 - 3) / 5), 10));
tile('bone', (x, y) => grain(mix([196, 186, 160], [110, 96, 86], y / 60), 12));
tile('strap', (x, y) => grain(mix(STRAP, [62, 54, 48], (y % 6 < 1 ? 1 : 0) + (rnd() < 0.06 ? 0.7 : 0)), 8));
tile('buckle', (x, y) => grain(x > 11 && x < 21 && y > 11 && y < 21 && !(x > 14 && x < 18 && y > 14 && y < 18) ? [128, 118, 84] : STRAP, 8));
tile('flesh', (x, y) => grain(mix(FLESH, [84, 16, 18], (Math.sin(x * 0.8 + Math.sin(y * 0.5) * 2) > 0.4 ? 0.7 : 0) + rnd() * 0.2), 18));
tile('blood', () => grain(mix(BLOOD, [50, 4, 6], rnd() * 0.7), 22));
tile('nail', (x, y) => grain(mix([66, 56, 58], [24, 16, 18], y / 32), 10));
// the blade: worn steel with long scratches; rust creeping from the back; blood towards the edge; the honed edge itself
{ const s = walks(6, 28); tile('steel', (x, y) => grain(mix(STEEL, [84, 88, 98], (s.has(x + ',' + y) ? 0.7 : 0) + (y < 3 ? 0.4 : 0)), 12)); }
{ const s = walks(5, 26), b = blot(9, 6, 7), b2 = blot(25, 10, 5); tile('steelRust', (x, y) => (b(x, y) || b2(x, y) ? grain(mix(RUST, [60, 34, 26], rnd()), 18) : grain(mix(STEEL, [84, 88, 98], s.has(x + ',' + y) ? 0.7 : 0), 12))); }
{ const d = walks(7, 24, true), b = blot(16, 26, 9); tile('steelBlood', (x, y) => (b(x, y) || d.has(x + ',' + y) ? grain(mix(BLOOD, [60, 6, 8], rnd() * 0.6), 20) : grain(mix(STEEL, [96, 100, 110], x % 11 < 1 ? 0.6 : 0), 12))); }
tile('edge', (x, y) => grain(mix([226, 230, 236], [150, 154, 164], (x * 7 + y * 3) % 9 < 2 ? 0.8 : 0), 10));
tile('back', (x, y) => grain(mix([70, 66, 70], RUST, rnd() < 0.3 ? 0.8 : 0.1), 12));

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const png = (data) => {
  const raw = Buffer.alloc((TW * 4 + 1) * TW); for (let y = 0; y < TW; y++) Buffer.from(data.buffer, y * TW * 4, TW * 4).copy(raw, y * (TW * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(TW, 0); ihdr.writeUInt32BE(TW, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};

// ───────────── model: 16 units = 1 m; the front is north (−z); +x is the "esq" side; 8 px of texture per unit ─────────────
const elements = [], id = () => crypto.randomUUID(), r2 = (v) => Math.round(v * 1000) / 1000;
const bone = (name, origin, rotation = [0, 0, 0]) => ({ name, origin: origin.map(r2), rotation, color: 0, uuid: id(), export: true, mirror_uv: false, isOpen: false, locked: false, visibility: true, autouv: 0, children: [] });
const sub = (parent, name, origin) => { const b = bone(name, origin); parent.children.push(b); return b; };
const uvOf = (t, w, h) => {
  if (!TILE[t]) throw new Error('ladrilho? ' + t);
  const [tx, ty] = TILE[t], pw = Math.max(1, Math.min(T, Math.round(w * 8))), ph = Math.max(1, Math.min(T, Math.round(h * 8)));
  const ox = Math.floor(rnd() * (T + 1 - pw)), oy = Math.floor(rnd() * (T + 1 - ph));
  return [tx * T + ox, ty * T + oy, tx * T + ox + pw, ty * T + oy + ph];
};
/** a box centred on x and z, its base at y0: [cx, y0, cz], width, height, depth; over = { down: 'nail' } swaps a face; rot = degrees about its centre (or about `at`) */
const box = (parent, name, [cx, y0, cz], w, h, d, t, over = {}, rot = null, at = null) => {
  const from = [cx - w / 2, y0, cz - d / 2].map(r2), to = [cx + w / 2, y0 + h, cz + d / 2].map(r2);
  const dims = { north: [w, h], south: [w, h], east: [d, h], west: [d, h], up: [w, d], down: [w, d] }, faces = {};
  for (const f in dims) faces[f] = { uv: uvOf(over[f] ?? t, ...dims[f]), texture: 0 };
  const el = { name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from, to, autouv: 0, color: 0, origin: rot ? (at ?? [cx, y0 + h / 2, cz]).map(r2) : [...parent.origin], faces, type: 'cube', uuid: id() };
  if (rot) el.rotation = rot.map(r2);
  elements.push(el); parent.children.push(el.uuid);
};

// heights of the joints, in units (the game's leg IK expects a 0.5 m thigh and a 0.48 m shin)
const HIP = 15.68, SPINE = 16.32, CHEST = 24.32, NECK = 29.12, HEAD = 32.64, KNEE = HIP - 8, ANKLE = KNEE - 7.68;

const quadril = bone('quadril', [0, HIP, 0]);
box(quadril, 'quadril', [0, HIP - 1.3, 0], 4.6, 2.5, 3.2, 'skinDark');
box(quadril, 'quadril_osso_esq', [1.9, HIP + 0.4, -0.5], 1.2, 1.0, 1.6, 'bone'); box(quadril, 'quadril_osso_dir', [-1.9, HIP + 0.4, -0.5], 1.2, 1.0, 1.6, 'bone');

const coluna = sub(quadril, 'coluna', [0, SPINE, 0]);
box(coluna, 'barriga', [0, SPINE, 0], 3.2, 8, 2.1, 'skin', { north: 'skinVein', south: 'skinDark' });
box(coluna, 'barriga_funda', [0, SPINE + 1.2, -0.2], 2.6, 3.4, 2.2, 'skinDark');                       // the sunken belly
for (let i = 0; i < 5; i++) box(coluna, `vertebra_${i + 1}`, [0, SPINE + 0.8 + i * 1.44, 1.15], 0.7, 0.8, 0.7, 'bone');
box(coluna, 'tira_1', [0, SPINE + 1.6, 0], 3.8, 0.85, 2.7, 'strap', { north: 'buckle' }, [0, 0, 20]);
box(coluna, 'tira_2', [0, SPINE + 4.5, 0], 3.8, 0.85, 2.7, 'strap', {}, [0, 0, -17]);

const peito = sub(coluna, 'peito', [0, CHEST, 0]);
box(peito, 'peito', [0, CHEST, 0], 4.8, 4.8, 2.7, 'skin', { north: 'skinBlood', south: 'skinVein' });
for (let i = 0; i < 4; i++) box(peito, `costela_${i + 1}`, [0, CHEST + 0.55 + i * 0.96, 0], 5.05, 0.28, 2.95, 'rib');
box(peito, 'tira_3', [0, CHEST + 2.1, 0], 5.4, 0.9, 3.25, 'strap', { north: 'buckle' }, [0, 0, 28]);
box(peito, 'tira_4', [0, CHEST - 0.4, 0], 1.0, 5.6, 3.15, 'strap', {}, [0, 0, -23]);
box(peito, 'omoplata_esq', [1.5, CHEST + 2.4, 1.3], 1.6, 2.0, 0.6, 'bone'); box(peito, 'omoplata_dir', [-1.5, CHEST + 2.4, 1.3], 1.6, 2.0, 0.6, 'bone');

const pescoco = sub(peito, 'pescoco', [0, NECK, 0]);
box(pescoco, 'pescoco', [0, NECK - 0.3, 0], 1.6, 3.9, 1.6, 'skinDark', { north: 'skinVein' });
box(pescoco, 'pescoco_tendao_esq', [0.7, NECK + 0.2, -0.5], 0.4, 3.2, 0.4, 'skinVein'); box(pescoco, 'pescoco_tendao_dir', [-0.7, NECK + 0.2, -0.5], 0.4, 3.2, 0.4, 'skinVein');

// no head: the neck ends in torn flesh, and the blade grows out of it
const cabeca = sub(pescoco, 'cabeca', [0, HEAD, 0]);
box(cabeca, 'toco', [0, HEAD - 0.3, 0], 2.3, 1.7, 2.3, 'flesh', { up: 'blood' });
box(cabeca, 'toco_borda', [0, HEAD + 1.0, 0.2], 2.7, 0.7, 2.5, 'flesh', { up: 'blood', north: 'blood' }, [8, 0, 5]);
box(cabeca, 'toco_osso', [0.2, HEAD + 0.9, 0.5], 0.9, 1.5, 0.9, 'bone', { up: 'blood' });
box(cabeca, 'toco_fiapo', [-0.9, HEAD - 1.6, -1.0], 0.35, 1.6, 0.35, 'flesh');

// the scythe blade: a crescent in the y–z plane, thin in x, its tang sunk in the neck, sweeping up and forward to a point
// that hooks down; the inside of the curve is the honed edge. Points are [forward, up] from the top of the neck.
const BLADE = [[-0.6, -0.6], [1.4, 2.0], [4.3, 3.3], [7.3, 3.2], [9.9, 1.9], [11.6, -0.2], [12.4, -2.4]].map(([f, u]) => [f * 0.9, u * 0.9]);
const WIDE = [2.3, 2.5, 2.3, 1.9, 1.4, 0.8], BY = HEAD + 1.2;
const lamina = sub(cabeca, 'lamina', [0, BY, 0]);
for (let k = 0; k + 1 < BLADE.length; k++) {
  const [f0, u0] = BLADE[k], [f1, u1] = BLADE[k + 1], len = Math.hypot(f1 - f0, u1 - u0) + 0.5, ang = Math.atan2(u1 - u0, f1 - f0) * 180 / Math.PI;
  const mid = [0, BY + (u0 + u1) / 2, -(f0 + f1) / 2], w = WIDE[k], tip = k >= BLADE.length - 3;
  // the flat of the blade, the thicker rusted back along the outside of the curve, and the bright edge along the inside
  box(lamina, `lamina_${k + 1}`, [0, mid[1] - w / 2, mid[2]], 0.34, w, len, tip ? 'steelBlood' : k % 2 ? 'steelRust' : 'steel', { down: 'edge' }, [ang, 0, 0], mid);
  box(lamina, `lamina_dorso_${k + 1}`, [0, mid[1] + w / 2 - 0.25, mid[2]], 0.62, 0.45, len, 'back', {}, [ang, 0, 0], mid);
  box(lamina, `lamina_fio_${k + 1}`, [0, mid[1] - w / 2 - 0.22, mid[2]], 0.16, 0.3, len, 'edge', {}, [ang, 0, 0], mid);
}
const [tf, tu] = BLADE[BLADE.length - 1];
sub(lamina, 'lamina_ponta', [0, BY + tu, -tf]);

for (const [s, m] of [['esq', 1], ['dir', -1]]) {
  // arms too long: the hands hang at the knees
  const ax = m * 3.04, sy = CHEST + 4.32, ey = sy - 8.8, hy = ey - 8.8;
  const braco = sub(peito, `braco_${s}`, [ax, sy, 0]);
  box(braco, `ombro_${s}`, [ax, sy - 0.7, 0], 1.7, 1.5, 1.8, 'skinDark');
  box(braco, `braco_${s}`, [ax, ey, 0], 1.45, 8.3, 1.4, 'skin', { north: 'skinVein' });
  const ante = sub(braco, `antebraco_${s}`, [ax, ey, 0]);
  box(ante, `cotovelo_${s}`, [ax, ey - 0.5, 0.15], 1.25, 1.0, 1.3, 'bone');
  box(ante, `antebraco_${s}`, [ax, hy, 0], 1.2, 8.5, 1.1, s === 'dir' ? 'skinBlood' : 'skinVein');
  const mao = sub(ante, `mao_${s}`, [ax, hy, 0]);
  if (LAMINA) {
    // no hand: the wrist ends in torn flesh and a blade grows out of it, thin in x, tilted forward of the forearm,
    // its honed edge to the front and a thick rusted back behind
    const TILT = 20, at = [ax, hy, 0], rot = [TILT, 0, 0];
    box(mao, `toco_mao_${s}`, [ax, hy - 1.0, 0], 1.45, 1.3, 1.3, 'flesh', { down: 'blood' });
    [[3.4, 1.9, 0, 'steelRust'], [3.0, 1.5, -0.2, 'steel'], [2.6, 0.95, -0.47, 'steelBlood']].reduce((top, [h, d, cz, t], k) => {
      box(mao, `garra_${s}_${k + 1}`, [ax, top - h, cz], 0.3, h + 0.15, d, t, { north: 'edge' }, rot, at);
      if (k < 2) box(mao, `garra_dorso_${s}_${k + 1}`, [ax, top - h, cz + d / 2 - 0.2], 0.58, h + 0.15, 0.42, 'back', {}, rot, at);
      box(mao, `garra_fio_${s}_${k + 1}`, [ax, top - h, cz - d / 2 - 0.1], 0.14, h + 0.15, 0.26, 'edge', {}, rot, at);
      return top - h;
    }, hy - 0.5);
    const a = TILT * Math.PI / 180, ty = -9.5, tz = -0.6;
    sub(mao, `garra_${s}`, [ax, hy + ty * Math.cos(a) - tz * Math.sin(a), ty * Math.sin(a) + tz * Math.cos(a)]);
  } else {
  box(mao, `palma_${s}`, [ax, hy - 1.3, 0], 1.5, 1.4, 0.7, 'skinDark');
  [-0.56, -0.19, 0.19, 0.56].forEach((fx, k) => { const d = sub(mao, `dedo_${s}_${k + 1}`, [ax + fx, hy - 1.3, 0]); box(d, `dedo_${s}_${k + 1}`, [ax + fx, hy - 4.4, 0], 0.32, 3.1, 0.34, 'skin', { down: 'nail' }); });
  }

  const lx = m * 1.6;
  const perna = sub(quadril, `perna_${s}`, [lx, HIP, 0]);
  box(perna, `coxa_${s}`, [lx, KNEE, 0], 1.9, 8, 1.8, 'skin', { north: 'skinVein' });
  const canela = sub(perna, `canela_${s}`, [lx, KNEE, 0]);
  box(canela, `joelho_${s}`, [lx, KNEE - 0.55, -0.25], 1.5, 1.1, 1.5, 'bone');
  box(canela, `canela_${s}`, [lx, ANKLE + 0.3, 0], 1.5, 7.4, 1.4, s === 'esq' ? 'skinBlood' : 'skinVein');
  const pe = sub(canela, `pe_${s}`, [lx, ANKLE, 0]);
  box(pe, `pe_${s}`, [lx, ANKLE, -0.96], 1.3, 0.64, 3.2, 'skinDark', { north: 'nail' });
}

const count = (n) => 1 + n.children.reduce((a, c) => a + (typeof c === 'string' ? 0 : count(c)), 0);
const tex = (name, i, data) => ({ path: '', name, folder: '', namespace: '', id: String(i), width: TW, height: TW, uv_width: TW, uv_height: TW, particle: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false, uuid: id(), source: 'data:image/png;base64,' + png(data).toString('base64') });
const model = {
  meta: { format_version: '4.10', model_format: 'free', box_uv: false },
  name: NAME, model_identifier: '', visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
  resolution: { width: TW, height: TW }, elements, outliner: [quadril],
  textures: [tex(`${NAME}.png`, 0, px)],
};
fs.mkdirSync(new URL('./', OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(model));
console.log(`${NAME}.bbmodel: ${elements.length} cubos, ${count(quadril)} ossos, ${nTiles} ladrilhos`);
