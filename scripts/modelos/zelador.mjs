// Generates src/assets/modelos/zelador.bbmodel: O Zelador as a Blockbench project (a tall, heavy man in a torn janitor's
// coverall, his head tied in an old cloth with a blood stain where each eye should be, a great rusted blade in his
// right hand), standing straight in a neutral rest pose, with one embedded texture. Once the model has been adjusted
// by hand in Blockbench THE FILE IS THE TRUTH: this script refuses to write over it without --force.
//   node scripts/modelos/zelador.mjs [--force]
import fs from 'fs'; import zlib from 'zlib'; import crypto from 'crypto';

const OUT = new URL('../../src/assets/modelos/zelador.bbmodel', import.meta.url);
if (fs.existsSync(OUT) && !process.argv.includes('--force')) {
  console.error('src/assets/modelos/zelador.bbmodel já existe; use --force para gerar por cima (apaga os ajustes feitos no Blockbench).');
  process.exit(1);
}

// ───────────── texture: 128×128, tiles of 32 px ─────────────
const TW = 128, T = 32, COLS = TW / T, px = new Uint8Array(TW * TW * 4);
let seed = 77; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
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
const SUIT = [62, 82, 92], SUIT_D = [38, 52, 60], SKIN = [128, 118, 108], BLOOD = [104, 14, 14], SACK = [150, 138, 110], SACK_D = [96, 86, 66], STEEL = [140, 142, 146], RUST = [104, 62, 40], GLOVE = [150, 128, 44];

// the coverall: a coarse weave, seams, grime
tile('suit', (x, y) => grain(mix(SUIT, SUIT_D, ((x + y) % 4 === 0 ? 0.35 : 0) + (x % 16 === 0 ? 0.5 : 0)), 10));
{ const b = blot(12, 20, 9), b2 = blot(25, 8, 5); tile('suitStain', (x, y) => grain(b(x, y) || b2(x, y) ? mix(SUIT_D, [44, 36, 26], rnd() * 0.8) : mix(SUIT, SUIT_D, (x + y) % 4 === 0 ? 0.35 : 0), 12)); }
{ const b = blot(16, 15, 8), d = walks(6, 22, true); tile('suitBlood', (x, y) => grain(b(x, y) || d.has(x + ',' + y) ? mix(BLOOD, [50, 6, 8], rnd() * 0.6) : mix(SUIT, SUIT_D, (x + y) % 4 === 0 ? 0.35 : 0), 14)); }
// torn: ragged holes with the grey skin showing, frayed pale threads round them
{ const h = blot(10, 12, 6), h2 = blot(23, 22, 5), f = blot(10, 12, 7.6), f2 = blot(23, 22, 6.6); tile('suitTear', (x, y) => grain(h(x, y) || h2(x, y) ? mix(SKIN, [70, 60, 60], rnd() * 0.5) : f(x, y) || f2(x, y) ? [150, 160, 164] : mix(SUIT, SUIT_D, (x + y) % 4 === 0 ? 0.35 : 0), 12)); }
tile('suitDark', (x, y) => grain(mix(SUIT_D, [22, 30, 36], y % 9 < 1 ? 0.7 : 0), 8));
tile('belt', (x, y) => grain(x > 11 && x < 21 && y > 10 && y < 22 && !(x > 14 && x < 18 && y > 13 && y < 19) ? [140, 128, 84] : mix([36, 28, 22], [60, 48, 36], y % 7 < 1 ? 1 : 0), 8));
// the name badge: a dirty white card with dark lines of writing nobody can read
tile('badge', (x, y) => grain(x < 2 || y < 2 || x > 29 || y > 29 ? [40, 40, 44] : y % 7 === 3 && x > 5 && x < 26 - (y % 3) * 4 ? [50, 50, 60] : [198, 192, 172], 10));
{ const w = walks(6, 24); tile('skin', (x, y) => grain(w.has(x + ',' + y) ? [86, 78, 100] : SKIN, 14)); }
tile('glove', (x, y) => grain(mix(GLOVE, [86, 70, 26], (y % 10 < 1 ? 0.7 : 0) + (rnd() < 0.08 ? 0.8 : 0)), 12));
tile('boot', (x, y) => grain(mix([26, 24, 24], [58, 54, 50], y < 4 ? 0.8 : x % 8 < 1 ? 0.5 : 0), 8));
// the cloth over his head: a coarse old sack, folds running down it
const fold = (x) => (Math.sin(x * 0.9) > 0.55 ? 0.45 : 0) + (Math.sin(x * 0.37 + 2) > 0.8 ? 0.3 : 0);
tile('sack', (x, y) => grain(mix(SACK, SACK_D, fold(x) + ((x + y * 3) % 5 === 0 ? 0.2 : 0)), 12));
// its face: no eyes, only a stain of old blood where each should be, run down the cloth
{ const e1 = blot(9, 11, 4.2), e2 = blot(23, 11, 4.2), d = new Set(); for (const ex of [8, 9, 10, 22, 23, 24]) { const len = 8 + rnd() * 12; for (let s = 0; s < len; s++) d.add(ex + ',' + (12 + s)); }
  tile('sackFace', (x, y) => grain(e1(x, y) || e2(x, y) ? mix([70, 8, 10], [30, 2, 4], rnd() * 0.7) : d.has(x + ',' + y) ? mix(BLOOD, [60, 6, 8], rnd() * 0.5) : mix(SACK, SACK_D, fold(x) * 0.6 + ((x + y * 3) % 5 === 0 ? 0.2 : 0)), 12)); }
tile('rope', (x, y) => grain(mix([120, 100, 62], [60, 48, 28], (x + y * 2) % 6 < 2 ? 0.8 : 0), 10));
{ const s = walks(7, 28), b = blot(8, 7, 7), b2 = blot(26, 22, 6); tile('steel', (x, y) => (b(x, y) || b2(x, y) ? grain(mix(RUST, [60, 34, 26], rnd()), 18) : grain(mix(STEEL, [80, 82, 90], s.has(x + ',' + y) ? 0.7 : 0), 12))); }
{ const d = walks(8, 24, true), b = blot(16, 24, 10); tile('steelBlood', (x, y) => (b(x, y) || d.has(x + ',' + y) ? grain(mix(BLOOD, [60, 6, 8], rnd() * 0.6), 20) : grain(mix(STEEL, [90, 92, 100], x % 11 < 1 ? 0.6 : 0), 12))); }
tile('edge', (x, y) => grain(mix([214, 216, 222], [140, 142, 150], (x * 7 + y * 3) % 9 < 2 ? 0.8 : 0), 10));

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
const sub = (parent, name, origin, rotation) => { const b = bone(name, origin, rotation); parent.children.push(b); return b; };
const uvOf = (t, w, h, whole) => {
  if (!TILE[t]) throw new Error('ladrilho? ' + t);
  const [tx, ty] = TILE[t]; if (whole) return [tx * T, ty * T, tx * T + T, ty * T + T];
  const pw = Math.max(1, Math.min(T, Math.round(w * 8))), ph = Math.max(1, Math.min(T, Math.round(h * 8)));
  const ox = Math.floor(rnd() * (T + 1 - pw)), oy = Math.floor(rnd() * (T + 1 - ph));
  return [tx * T + ox, ty * T + oy, tx * T + ox + pw, ty * T + oy + ph];
};
/** a box centred on x and z, its base at y0: [cx, y0, cz], width, height, depth; over = { north: 'badge' } swaps a face ('!name' = the whole tile); rot = degrees about its centre */
const box = (parent, name, [cx, y0, cz], w, h, d, t, over = {}, rot = null) => {
  const from = [cx - w / 2, y0, cz - d / 2].map(r2), to = [cx + w / 2, y0 + h, cz + d / 2].map(r2);
  const dims = { north: [w, h], south: [w, h], east: [d, h], west: [d, h], up: [w, d], down: [w, d] }, faces = {};
  for (const f in dims) { const n = over[f] ?? t, whole = n[0] === '!'; faces[f] = { uv: uvOf(whole ? n.slice(1) : n, ...dims[f], whole), texture: 0 }; }
  const el = { name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from, to, autouv: 0, color: 0, origin: rot ? [cx, y0 + h / 2, cz].map(r2) : [...parent.origin], faces, type: 'cube', uuid: id() };
  if (rot) el.rotation = rot.map(r2);
  elements.push(el); parent.children.push(el.uuid);
};

// heights of the joints, in units: he stands 2.2 m
const HIP = 17, WAIST = 18, CHEST = 24.5, NECK = 30, KNEE = 9, ANKLE = 1.2, SHOULDER = 28.6, ELBOW = 21, WRIST = 13.6;

const quadril = bone('quadril', [0, HIP, 0]);
box(quadril, 'quadril', [0, HIP - 2, 0], 7.4, 3.4, 4.6, 'suitDark');
box(quadril, 'cinto', [0, HIP + 0.9, 0], 7.8, 1.3, 5.0, 'belt');
box(quadril, 'chaves', [3.4, HIP - 1.4, -1.9], 0.9, 2.2, 0.5, 'belt', {}, [0, 0, 12]);
box(quadril, 'pano_de_chao', [-3.3, HIP - 2.6, -1.4], 1.6, 3.6, 0.5, 'sack', {}, [0, 0, -6]);   // a floor rag tucked in the belt

const tronco = sub(quadril, 'tronco', [0, WAIST, 0]);
box(tronco, 'barriga', [0, WAIST, 0], 7.6, 6.6, 4.8, 'suit', { north: 'suitStain', south: 'suitTear' });
const peito = sub(tronco, 'peito', [0, CHEST, 0]);
box(peito, 'peito', [0, CHEST, 0], 9.4, 5.6, 5.4, 'suit', { north: 'suitBlood', south: 'suitStain' });
box(peito, 'cracha', [2.5, CHEST + 2.6, -2.75], 2.0, 1.4, 0.2, 'suitDark', { north: '!badge' });
box(peito, 'rasgo_peito', [-2.2, CHEST + 0.6, -2.72], 3.2, 3.4, 0.15, 'suitTear');
box(peito, 'ombros', [0, CHEST + 4.6, 0.2], 11.6, 1.8, 5.0, 'suit', { up: 'suitStain' });
box(peito, 'gola', [0, NECK - 0.6, 0], 4.4, 1.2, 4.2, 'suitDark');

// the head: a lumpy bundle of old cloth tied at the neck, sagging a little to one side
const cabeca = sub(peito, 'cabeca', [0, NECK, 0]);
box(cabeca, 'pescoco', [0, NECK - 0.2, 0], 2.8, 1.4, 2.8, 'skin');
box(cabeca, 'corda', [0, NECK + 0.7, 0], 3.9, 0.7, 3.9, 'rope');
box(cabeca, 'pano', [0, NECK + 1.2, 0], 4.6, 4.9, 4.8, 'sack', { north: '!sackFace' });
box(cabeca, 'pano_topo', [0.3, NECK + 5.6, 0.2], 3.6, 0.9, 3.8, 'sack', {}, [0, 0, -7]);
box(cabeca, 'pano_sobra', [0, NECK - 0.9, -1.7], 3.0, 1.9, 0.5, 'sack', {}, [-14, 0, 0]);   // the loose end of the cloth, hanging under the knot
box(cabeca, 'pano_no', [1.9, NECK + 0.5, 1.6], 1.3, 1.3, 1.3, 'rope', {}, [20, 30, 0]);

for (const [s, m] of [['esq', 1], ['dir', -1]]) {
  const ax = m * 6.3;
  const braco = sub(peito, `braco_${s}`, [ax, SHOULDER, 0]);
  box(braco, `ombro_${s}`, [ax, SHOULDER - 1.4, 0], 3.3, 2.8, 3.6, 'suit', { up: 'suitStain' });
  box(braco, `braco_${s}`, [ax, ELBOW, 0], 2.9, SHOULDER - ELBOW - 1.2, 3.1, s === 'esq' ? 'suitTear' : 'suit');
  box(braco, `manga_${s}`, [ax, ELBOW - 0.2, 0], 3.3, 1.2, 3.5, 'suitDark');                       // the sleeve rolled up
  const ante = sub(braco, `antebraco_${s}`, [ax, ELBOW, 0]);
  box(ante, `antebraco_${s}`, [ax, WRIST + 1.6, 0], 2.5, ELBOW - WRIST - 1.6, 2.6, 'skin');
  box(ante, `luva_punho_${s}`, [ax, WRIST, 0], 2.9, 1.9, 3.0, 'glove');
  const mao = sub(ante, `mao_${s}`, [ax, WRIST, 0]);
  box(mao, `luva_${s}`, [ax, WRIST - 2.4, 0], 2.6, 2.5, 2.9, 'glove');

  const lx = m * 2.1;
  const perna = sub(quadril, `perna_${s}`, [lx, HIP, 0]);
  box(perna, `coxa_${s}`, [lx, KNEE, 0], 3.5, HIP - KNEE - 1.4, 3.7, 'suit', { north: s === 'dir' ? 'suitTear' : 'suitStain' });
  const canela = sub(perna, `canela_${s}`, [lx, KNEE, 0]);
  box(canela, `joelho_${s}`, [lx, KNEE - 0.9, -0.3], 3.3, 1.9, 3.5, 'suitDark');
  box(canela, `canela_${s}`, [lx, ANKLE + 1.6, 0], 3.1, KNEE - ANKLE - 2.2, 3.3, 'suit', { south: 'suitStain' });
  const pe = sub(canela, `pe_${s}`, [lx, ANKLE, 0]);
  box(pe, `bota_cano_${s}`, [lx, ANKLE - 0.2, 0], 3.3, 2.2, 3.5, 'boot');
  box(pe, `bota_${s}`, [lx, 0, -1.1], 3.3, 1.5, 6.0, 'boot');
}

// the great blade: gripped in the right hand, it trails behind him with its point on the floor. The group `espada`
// is tilted in the file (the game adds its own turns on top), and `espada_ponta` marks the point.
const mao = (function find(n) { if (n.name === 'mao_dir') return n; for (const c of n.children) if (typeof c !== 'string') { const r = find(c); if (r) return r; } return null; })(quadril);
const GX = -6.3, GY = WRIST - 1.2, LEN = 30, TILT = Math.asin(GY / (LEN + 3)) * 180 / Math.PI;
const espada = sub(mao, 'espada', [GX, GY, 0], [r2(TILT), 0, 0]);
box(espada, 'espada_cabo', [GX, GY - 0.45, -1.2], 0.9, 0.9, 6.4, 'rope');
box(espada, 'espada_guarda', [GX, GY - 1.9, 2.6], 1.3, 3.8, 0.9, 'steel');
// the blade runs back (+z) from the guard: a long slab, its lower side the edge, the far end cut on a slant
box(espada, 'espada_lamina_1', [GX, GY - 2.6, 3 + 9], 0.55, 5.2, 18, 'steel', { down: 'edge' });
box(espada, 'espada_lamina_2', [GX, GY - 2.6, 3 + 18 + 4.5], 0.55, 5.2, 9, 'steelBlood', { down: 'edge' });
box(espada, 'espada_lamina_ponta', [GX, GY - 2.1, 3 + 27 + 1.4], 0.5, 3.6, 4.2, 'steelBlood', { down: 'edge' }, [-28, 0, 0]);
box(espada, 'espada_fio', [GX, GY - 2.85, 3 + 13.5], 0.2, 0.35, 27, 'edge');
box(espada, 'espada_dorso', [GX, GY + 2.3, 3 + 13], 0.85, 0.5, 26, 'steel');
sub(espada, 'espada_ponta', [GX, GY - 2.4, 3 + LEN]);

const count = (n) => 1 + n.children.reduce((a, c) => a + (typeof c === 'string' ? 0 : count(c)), 0);
const tex = (name, i, data) => ({ path: '', name, folder: '', namespace: '', id: String(i), width: TW, height: TW, uv_width: TW, uv_height: TW, particle: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false, uuid: id(), source: 'data:image/png;base64,' + png(data).toString('base64') });
const model = {
  meta: { format_version: '4.10', model_format: 'free', box_uv: false },
  name: 'zelador', model_identifier: '', visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
  resolution: { width: TW, height: TW }, elements, outliner: [quadril],
  textures: [tex('zelador.png', 0, px)],
};
fs.mkdirSync(new URL('./', OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(model));
console.log(`zelador.bbmodel: ${elements.length} cubos, ${count(quadril)} ossos, ${nTiles} ladrilhos`);
