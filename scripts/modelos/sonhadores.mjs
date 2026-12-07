// Generates the four dreamers as Blockbench projects, src/assets/modelos/{denis,bianca,emy,douglas}.bbmodel: each one
// standing straight in a neutral rest pose, arms hanging, a double-barrelled shotgun in the right hand pointing
// forward, with one embedded texture. They share one skeleton (the same bone names), so the game poses them alike.
// Once a model has been adjusted by hand in Blockbench THE FILE IS THE TRUTH: this script refuses to write over it
// without --force.
//   node scripts/modelos/sonhadores.mjs [denis|bianca|emy|douglas|todos] [--force]
import fs from 'fs'; import zlib from 'zlib'; import crypto from 'crypto';

const ALL = ['denis', 'bianca', 'emy', 'douglas'];
const pick = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'todos';
if (pick !== 'todos' && !ALL.includes(pick)) { console.error(`quem? ${pick} (use ${ALL.join(', ')} ou todos)`); process.exit(1); }
const force = process.argv.includes('--force');

const clamp = (v) => Math.max(0, Math.min(255, v | 0)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };

/** One dreamer: their palette, their build and what they wear. `h` metres tall, `w` how broad. */
const CHARS = {
  // a young man in a dark hoodie (hood down), jeans and dirty white sneakers, short dark hair
  denis: { h: 1.75, w: 1.0, seed: 11, skin: [196, 150, 120], hair: [34, 26, 22], top: [46, 50, 60], top2: [30, 33, 40], pants: [56, 74, 104], pants2: [38, 50, 72], shoe: [196, 194, 188], sole: [60, 56, 54] },
  // a young woman in a burgundy jacket, dark trousers and boots, long brown hair down her back
  bianca: { h: 1.69, w: 0.92, seed: 23, skin: [214, 172, 142], hair: [96, 58, 34], top: [124, 28, 38], top2: [80, 16, 24], pants: [40, 40, 48], pants2: [26, 26, 32], shoe: [56, 38, 28], sole: [30, 22, 18] },
  // a small young woman: a short black bob with a fringe, an oversized pale-yellow cardigan, a school skirt, dark tights
  emy: { h: 1.62, w: 0.88, seed: 37, skin: [228, 192, 162], hair: [18, 16, 22], top: [214, 196, 122], top2: [168, 150, 86], pants: [34, 32, 40], pants2: [24, 22, 28], shoe: [26, 22, 22], sole: [14, 12, 12], skirt: [58, 62, 96], skirt2: [96, 36, 40] },
  // a big broad man: a green-and-brown flannel shirt open over a grey tee, a beard, a cap, cargo trousers, work boots
  douglas: { h: 1.82, w: 1.2, seed: 53, skin: [152, 106, 78], hair: [44, 32, 24], top: [72, 96, 60], top2: [98, 62, 38], tee: [132, 132, 136], pants: [106, 98, 72], pants2: [76, 70, 50], shoe: [96, 66, 38], sole: [40, 30, 22], cap: [54, 62, 46] },
};

function make(who) {
  const C = CHARS[who];
  const OUT = new URL(`../../src/assets/modelos/${who}.bbmodel`, import.meta.url);
  if (fs.existsSync(OUT) && !force) { console.error(`src/assets/modelos/${who}.bbmodel já existe; use --force para gerar por cima (apaga os ajustes feitos no Blockbench).`); return; }

  // ───────────── texture: 128×128, tiles of 32 px ─────────────
  const TW = 128, T = 32, COLS = TW / T, px = new Uint8Array(TW * TW * 4);
  let seed = C.seed; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const grain = (c, n) => { const d = (rnd() - 0.5) * n; return c.map((v) => v + d); };
  const TILE = {}; let nTiles = 0;
  const tile = (name, fn) => {
    const k = nTiles++; if (k >= COLS * COLS) throw new Error('textura cheia'); TILE[name] = [k % COLS, (k / COLS) | 0];
    const [tx, ty] = TILE[name];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = fn(x, y), i = (tx * T + x + (ty * T + y) * TW) * 4; px[i] = clamp(c[0]); px[i + 1] = clamp(c[1]); px[i + 2] = clamp(c[2]); px[i + 3] = 255; }
  };
  const DIRT = [70, 58, 46];
  const grime = (c, k = 0.06) => (rnd() < k ? mix(c, DIRT, 0.5) : c);

  // the top: hoodie, jacket, cardigan or flannel; `top2` the darker cloth, the seams and the plaid
  if (who === 'douglas') {
    const plaid = (x, y) => mix(C.top, C.top2, (x % 10 < 3 ? 0.55 : 0) + (y % 10 < 3 ? 0.55 : 0) + (x % 10 === 5 || y % 10 === 5 ? 0.25 : 0));
    tile('top', (x, y) => grain(grime(plaid(x, y)), 10));
    // open over the tee: the shirt at both sides, the grey tee in the middle, a button line on each edge
    tile('topFront', (x, y) => grain(x > 10 && x < 22 ? grime(C.tee) : x === 10 || x === 22 ? [60, 52, 40] : plaid(x, y), 10));
    tile('topDark', (x, y) => grain(mix(plaid(x, y), [20, 20, 16], 0.4), 8));
  } else if (who === 'emy') {
    // a chunky knit: rows of loops, buttons down the front
    const knit = (x, y) => mix(C.top, C.top2, (x % 4 === 0 ? 0.35 : 0) + ((x + (y >> 1)) % 4 === 0 ? 0.2 : 0));
    tile('top', (x, y) => grain(grime(knit(x, y), 0.03), 8));
    tile('topFront', (x, y) => grain(x > 14 && x < 18 ? (y % 8 === 3 && x === 16 ? [90, 70, 40] : C.top2) : knit(x, y), 8));
    tile('topDark', (x, y) => grain(mix(knit(x, y), [70, 60, 30], 0.35), 8));
  } else {
    const cloth = (x, y) => mix(C.top, C.top2, ((x + y) % 5 === 0 ? 0.25 : 0) + (x % 16 === 0 ? 0.4 : 0));
    tile('top', (x, y) => grain(grime(cloth(x, y)), 10));
    // Denis: the hoodie's front pocket and its strings; Bianca: the jacket's zip and its collar
    tile('topFront', who === 'denis'
      ? (x, y) => grain(y > 18 && x > 5 && x < 27 && (y === 19 || x === 6 || x === 26) ? C.top2 : y < 12 && (x === 13 || x === 19) ? [170, 170, 170] : cloth(x, y), 10)
      : (x, y) => grain(x === 15 || x === 16 ? (y % 3 === 0 ? [150, 150, 156] : [90, 90, 96]) : x > 8 && x < 24 && y < 3 ? C.top2 : cloth(x, y), 10));
    tile('topDark', (x, y) => grain(mix(cloth(x, y), [16, 14, 16], 0.45), 8));
  }
  // trousers / tights, with a seam and worn knees
  tile('pants', (x, y) => grain(grime(mix(C.pants, C.pants2, (x % 16 === 0 ? 0.6 : 0) + ((x + y * 2) % 7 === 0 ? 0.2 : 0))), 10));
  tile('pantsDark', (x, y) => grain(mix(C.pants2, [10, 10, 12], y % 8 < 1 ? 0.5 : 0), 8));
  tile('shoe', (x, y) => grain(y > 24 ? C.sole : mix(C.shoe, C.sole, (x % 8 === 0 ? 0.4 : 0) + (rnd() < 0.08 ? 0.4 : 0)), 8));
  if (C.skirt) tile('skirt', (x, y) => grain(mix(C.skirt, C.skirt2, (x % 8 < 1 ? 0.7 : 0) + (y % 8 < 1 ? 0.7 : 0) + (x % 4 === 2 ? 0.15 : 0)), 6));
  if (C.cap) { tile('cap', (x, y) => grain(mix(C.cap, [26, 30, 22], (x + y) % 6 === 0 ? 0.3 : 0), 8)); tile('capFront', (x, y) => grain(x > 10 && x < 22 && y > 10 && y < 20 ? (x > 12 && x < 20 && y > 12 && y < 18 ? [170, 150, 90] : [120, 60, 40]) : C.cap, 8)); }
  tile('skin', (x, y) => grain(C.skin, 8));
  const strands = (x, y) => mix(C.hair, [8, 6, 6], (x * 3 + (y >> 2)) % 5 === 0 ? 0.35 : 0);
  tile('hair', (x, y) => grain(strands(x, y), 10));
  // the face: hairline (or the cap's shadow), brows, eyes with a pale glint, the nose's shadow, a mouth; Douglas's beard
  const HAIRLINE = who === 'emy' ? 11 : who === 'douglas' ? 3 : 6;
  tile('face', (x, y) => {
    const eyeY = 14, eye = (cx) => Math.abs(x - cx) <= 1 && Math.abs(y - eyeY) <= 1;
    if (y < HAIRLINE + (who === 'bianca' && (x < 6 || x > 25) ? 6 : 0)) return grain(who === 'douglas' ? mix(C.skin, [40, 30, 24], 0.5) : strands(x, y), 8);
    if (who === 'douglas' && (y > 20 || (y > 17 && (x < 9 || x > 22)))) return grain(y === 23 && x > 11 && x < 21 ? [90, 40, 34] : strands(x, y), 12);
    if (eye(10) || eye(21)) return x === 10 || x === 21 ? (y === eyeY - 1 ? [220, 220, 210] : [24, 20, 18]) : [236, 230, 220];
    if (y === eyeY - 3 && ((x > 7 && x < 13) || (x > 18 && x < 24))) return mix(C.hair, C.skin, 0.2);
    if ((x === 15 || x === 16) && y > 15 && y < 20) return grain(mix(C.skin, [90, 50, 40], 0.25), 4);
    if (y === 23 && x > 12 && x < 20) return mix(C.skin, [110, 40, 40], 0.6);
    return grain(mix(C.skin, [120, 60, 60], (y > 16 && y < 21 && (x < 9 || x > 22)) ? 0.12 : 0), 6);
  });
  // the gun: dark blued barrels, a scratched wooden stock
  tile('steel', (x, y) => grain(mix([46, 48, 54], [96, 100, 108], (x + y * 3) % 11 === 0 ? 0.8 : 0), 8));
  tile('wood', (x, y) => grain(mix([104, 64, 36], [60, 34, 18], (Math.sin(y * 0.6 + x * 0.1) > 0.6 ? 0.6 : 0) + (rnd() < 0.05 ? 0.5 : 0)), 8));

  const png = () => {
    const raw = Buffer.alloc((TW * 4 + 1) * TW); for (let y = 0; y < TW; y++) Buffer.from(px.buffer, y * TW * 4, TW * 4).copy(raw, y * (TW * 4 + 1) + 1);
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(TW, 0); ihdr.writeUInt32BE(TW, 4); ihdr[8] = 8; ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };

  // ───────────── model: 16 units = 1 m; the front is north (−z); +x is the "esq" side; 8 px of texture per unit ─────────────
  const elements = [], id = () => crypto.randomUUID(), r2 = (v) => Math.round(v * 1000) / 1000;
  const bone = (name, origin) => ({ name, origin: origin.map(r2), rotation: [0, 0, 0], color: 0, uuid: id(), export: true, mirror_uv: false, isOpen: false, locked: false, visibility: true, autouv: 0, children: [] });
  const sub = (parent, name, origin) => { const b = bone(name, origin); parent.children.push(b); return b; };
  const uvOf = (t, w, h, whole) => {
    if (!TILE[t]) throw new Error('ladrilho? ' + t);
    const [tx, ty] = TILE[t]; if (whole) return [tx * T, ty * T, tx * T + T, ty * T + T];
    const pw = Math.max(1, Math.min(T, Math.round(w * 8))), ph = Math.max(1, Math.min(T, Math.round(h * 8)));
    const ox = Math.floor(rnd() * (T + 1 - pw)), oy = Math.floor(rnd() * (T + 1 - ph));
    return [tx * T + ox, ty * T + oy, tx * T + ox + pw, ty * T + oy + ph];
  };
  /** a box centred on x and z, its base at y0; over = { north: 'face' } swaps a face ('!name' = the whole tile); rot = degrees about its centre */
  const box = (parent, name, [cx, y0, cz], w, h, d, t, over = {}, rot = null) => {
    const from = [cx - w / 2, y0, cz - d / 2].map(r2), to = [cx + w / 2, y0 + h, cz + d / 2].map(r2);
    const dims = { north: [w, h], south: [w, h], east: [d, h], west: [d, h], up: [w, d], down: [w, d] }, faces = {};
    for (const f in dims) { const n = over[f] ?? t, whole = n[0] === '!'; faces[f] = { uv: uvOf(whole ? n.slice(1) : n, ...dims[f], whole), texture: 0 }; }
    const el = { name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from, to, autouv: 0, color: 0, origin: rot ? [cx, y0 + h / 2, cz].map(r2) : [...parent.origin], faces, type: 'cube', uuid: id() };
    if (rot) el.rotation = rot.map(r2);
    elements.push(el); parent.children.push(el.uuid);
  };

  // the joints, for a 1.75 m body, scaled to this one's height; widths scaled by how broad they are
  const S = C.h / 1.75, W = C.w, j = (v) => v * S;
  const ANKLE = j(1), KNEE = j(7.6), HIP = j(14.6), WAIST = j(15.2), CHEST = j(19.4), NECK = j(23.6), SHOULDER = j(22.7), ELBOW = j(18.4), WRIST = j(14.0), TOP = j(28);

  const quadril = bone('quadril', [0, HIP, 0]);
  box(quadril, 'quadril', [0, HIP - j(1.6), 0], 5.4 * W, j(2.4), 3.2 * W, 'pants');
  if (who === 'emy') box(quadril, 'saia', [0, HIP - j(3.4), 0], 6.2 * W, j(4.0), 4.0 * W, 'skirt');
  if (who === 'douglas') box(quadril, 'cinto', [0, HIP + j(0.5), 0], 5.6 * W, j(0.8), 3.4 * W, 'pantsDark');

  const tronco = sub(quadril, 'tronco', [0, WAIST, 0]);
  const longTop = who === 'emy' ? j(1.6) : who === 'denis' ? j(0.6) : 0;   // the cardigan and the hoodie come down over the hips
  box(tronco, 'barriga', [0, WAIST - longTop, 0], 5.6 * W, CHEST - WAIST + longTop, 3.3 * W, 'top', { north: 'topFront' });
  const peito = sub(tronco, 'peito', [0, CHEST, 0]);
  box(peito, 'peito', [0, CHEST, 0], 6.4 * W, NECK - CHEST - j(0.6), 3.6 * W, 'top', { north: 'topFront' });
  box(peito, 'ombros', [0, NECK - j(1.4), 0], 7.4 * W, j(1.0), 3.5 * W, 'top');
  if (who === 'denis') box(peito, 'capuz', [0, NECK - j(1.6), 1.6 * W], 4.6 * W, j(2.2), 1.6, 'topDark');            // the hood, down on his back
  if (who === 'bianca') box(peito, 'gola', [0, NECK - j(0.9), 0], 4.2 * W, j(1.0), 3.8 * W, 'topDark');
  if (who === 'douglas') { box(peito, 'gola', [0, NECK - j(0.8), 0.2], 4.6 * W, j(0.9), 3.6 * W, 'topDark'); }

  const cabeca = sub(peito, 'cabeca', [0, NECK, 0]);
  const HW = 4.2 * Math.min(1.08, Math.max(0.94, W)), HD = 4.4;
  box(cabeca, 'pescoco', [0, NECK - j(0.4), 0], 2.0 * W, j(1.2), 2.0 * W, 'skin');
  box(cabeca, 'cabeca', [0, NECK + j(0.6), 0], HW, TOP - NECK - j(0.6), HD, 'skin', { north: '!face' });
  const HT = TOP;   // the top of the head
  if (who === 'denis') {
    box(cabeca, 'cabelo', [0, HT - j(0.6), 0.2], HW + 0.4, j(1.2), HD + 0.2, 'hair');
    box(cabeca, 'cabelo_nuca', [0, HT - j(3.0), HD / 2 - 0.1], HW + 0.3, j(2.6), 0.6, 'hair');
  } else if (who === 'bianca') {
    box(cabeca, 'cabelo', [0, HT - j(0.7), 0.1], HW + 0.5, j(1.3), HD + 0.4, 'hair');
    box(cabeca, 'cabelo_costas', [0, NECK - j(5.2), HD / 2 + 0.2], HW + 0.4, HT - NECK + j(4.4), 1.0, 'hair');        // long, down her back
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${m > 0 ? 'esq' : 'dir'}`, [m * (HW / 2 + 0.2), NECK - j(1.0), 0.6], 0.5, HT - NECK, HD - 1.0, 'hair');
  } else if (who === 'emy') {
    box(cabeca, 'cabelo', [0, HT - j(0.8), 0.1], HW + 0.6, j(1.5), HD + 0.5, 'hair');
    box(cabeca, 'franja', [0, HT - j(2.2), -HD / 2 - 0.15], HW + 0.4, j(1.6), 0.5, 'hair');                            // the fringe over her brows
    box(cabeca, 'cabelo_nuca', [0, NECK + j(0.4), HD / 2], HW + 0.6, HT - NECK - j(0.4), 0.8, 'hair');
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${m > 0 ? 'esq' : 'dir'}`, [m * (HW / 2 + 0.25), NECK + j(0.4), 0.1], 0.6, HT - NECK - j(0.6), HD + 0.3, 'hair');   // the bob, to her chin
  } else {
    box(cabeca, 'bone', [0, HT - j(0.9), 0.1], HW + 0.5, j(1.6), HD + 0.5, 'cap', { north: '!capFront' });
    box(cabeca, 'aba', [0, HT - j(1.0), -HD / 2 - 1.4], HW + 0.2, 0.35, 2.6, 'cap');
    box(cabeca, 'barba', [0, NECK + j(0.3), -HD / 2 + 0.6], HW + 0.2, j(1.8), 1.6, 'hair');
    box(cabeca, 'cabelo_nuca', [0, NECK + j(1.0), HD / 2], HW + 0.2, j(1.6), 0.5, 'hair');
  }

  let maoDir = null;
  for (const [s, m] of [['esq', 1], ['dir', -1]]) {
    const ax = m * 4.3 * W, aw = 1.9 * W, sleeve = who === 'emy' ? 'top' : who === 'douglas' ? 'top' : 'top';
    const braco = sub(peito, `braco_${s}`, [ax, SHOULDER, 0]);
    box(braco, `braco_${s}`, [ax, ELBOW, 0], aw, SHOULDER - ELBOW + j(0.6), aw + 0.1, sleeve);
    const ante = sub(braco, `antebraco_${s}`, [ax, ELBOW, 0]);
    // Emy's sleeves come down over her hands; Douglas has his rolled up
    const cuff = who === 'emy' ? WRIST - j(1.0) : who === 'douglas' ? ELBOW - j(1.6) : WRIST + j(0.4);
    box(ante, `manga_${s}`, [ax, cuff, 0], aw - 0.05, ELBOW - cuff, aw, sleeve);
    if (cuff > WRIST + j(0.2)) box(ante, `antebraco_${s}`, [ax, WRIST, 0], aw - 0.4, cuff - WRIST, aw - 0.3, 'skin');
    const mao = sub(ante, `mao_${s}`, [ax, WRIST, 0]);
    box(mao, `mao_${s}`, [ax, WRIST - j(1.9), 0], aw - 0.3, j(1.9), aw - 0.2, 'skin');
    if (s === 'dir') maoDir = mao;

    const lx = m * 1.45 * W, lw = 2.3 * W;
    const perna = sub(quadril, `perna_${s}`, [lx, HIP, 0]);
    box(perna, `coxa_${s}`, [lx, KNEE, 0], lw, HIP - KNEE - j(0.8), lw + 0.1, 'pants');
    if (who === 'douglas') box(perna, `bolso_${s}`, [lx + m * (lw / 2 + 0.25), KNEE + j(2.0), 0], 0.5, j(2.4), 1.6, 'pantsDark');   // cargo pockets
    const canela = sub(perna, `canela_${s}`, [lx, KNEE, 0]);
    box(canela, `canela_${s}`, [lx, ANKLE + j(0.4), 0], lw - 0.2, KNEE - ANKLE - j(0.4), lw - 0.1, 'pants');
    if (who === 'bianca' || who === 'douglas') box(canela, `bota_cano_${s}`, [lx, ANKLE, 0], lw + 0.1, j(who === 'bianca' ? 4.0 : 2.2), lw + 0.2, 'shoe');
    const pe = sub(canela, `pe_${s}`, [lx, ANKLE, 0]);
    box(pe, `sapato_${s}`, [lx, 0, -0.7], lw + 0.05, ANKLE + j(0.5), lw + 1.6, 'shoe');
  }

  // the shotgun: gripped in the right hand, pointing forward (−z), the stock running back along the forearm.
  // `arma_apoio` marks the fore-end, where the left hand holds it.
  const GX = -4.3 * W, GY = WRIST - j(1.0);
  const arma = sub(maoDir, 'arma', [GX, GY, 0]);
  box(arma, 'arma_coronha', [GX, GY - 0.9, 3.0], 0.9, 1.5, 4.4, 'wood');
  box(arma, 'arma_punho', [GX, GY - 0.6, 0.3], 0.8, 1.1, 1.8, 'wood');
  box(arma, 'arma_corpo', [GX, GY - 0.1, -1.4], 1.0, 1.1, 2.2, 'steel');
  for (const k of [-1, 1]) box(arma, `arma_cano_${k > 0 ? 'esq' : 'dir'}`, [GX + k * 0.24, GY + 0.35, -6.8], 0.48, 0.5, 9.6, 'steel');
  box(arma, 'arma_telha', [GX, GY - 0.2, -5.0], 0.9, 0.55, 3.6, 'wood');
  sub(arma, 'arma_apoio', [GX, GY, -3.6]);

  const count = (n) => 1 + n.children.reduce((a, c) => a + (typeof c === 'string' ? 0 : count(c)), 0);
  const tex = { path: '', name: `${who}.png`, folder: '', namespace: '', id: '0', width: TW, height: TW, uv_width: TW, uv_height: TW, particle: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false, uuid: id(), source: 'data:image/png;base64,' + png().toString('base64') };
  const model = {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false },
    name: who, model_identifier: '', visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: TW, height: TW }, elements, outliner: [quadril], textures: [tex],
  };
  fs.mkdirSync(new URL('./', OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(model));
  console.log(`${who}.bbmodel: ${elements.length} cubos, ${count(quadril)} ossos, ${nTiles} ladrilhos`);
}

for (const who of pick === 'todos' ? ALL : [pick]) make(who);
