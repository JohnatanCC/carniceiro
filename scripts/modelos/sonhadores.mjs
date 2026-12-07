// Generates the four dreamers as Blockbench projects, src/assets/modelos/{denis,bianca,emy,douglas}.bbmodel: each one
// standing straight in a neutral rest pose, arms hanging, a double-barrelled shotgun in the right hand pointing
// forward, with one embedded texture painted face by face (10 px per unit: faces, folds, seams, laces, buttons).
// They share one skeleton (the same bone names), so the game poses them alike.
// Once a model has been adjusted by hand in Blockbench THE FILE IS THE TRUTH: this script refuses to write over it
// without --force.
//   node scripts/modelos/sonhadores.mjs [denis|bianca|emy|douglas|todos] [--force]
import fs from 'fs'; import zlib from 'zlib'; import crypto from 'crypto';

const ALL = ['denis', 'bianca', 'emy', 'douglas'];
const pick = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'todos';
if (pick !== 'todos' && !ALL.includes(pick)) { console.error(`quem? ${pick} (use ${ALL.join(', ')} ou todos)`); process.exit(1); }
const force = process.argv.includes('--force');

const clamp = (v) => Math.max(0, Math.min(255, v | 0)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));
const darken = (c, k) => mix(c, [0, 0, 0], k), lighten = (c, k) => mix(c, [255, 255, 255], k);
const mod = (v, m) => ((v % m) + m) % m;
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
/** RGBA → PNG, each row with the filter that packs it best */
const png = (px, TW) => {
  const st = TW * 4, raw = Buffer.alloc((st + 1) * TW), cand = Buffer.alloc(st), best = Buffer.alloc(st); let prev = Buffer.alloc(st);
  for (let y = 0; y < TW; y++) {
    const cur = Buffer.from(px.buffer, y * st, st); let bestScore = Infinity, bestF = 0;
    for (let f = 0; f < 5; f++) {
      let score = 0;
      for (let i = 0; i < st; i++) {
        const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0;
        let p = 0;
        if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
        else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const v = (cur[i] - p) & 255; cand[i] = v; score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) { bestScore = score; bestF = f; cand.copy(best); }
    }
    raw[y * (st + 1)] = bestF; best.copy(raw, y * (st + 1) + 1); prev = cur;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(TW, 0); ihdr.writeUInt32BE(TW, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

/**
 * One dreamer: their palette, their build and what they wear. `h` metres tall, `w` how broad; `hairline` how far down
 * the face the hair comes (0..1), `fem` the softer face (lashes, lips), `stubble` / `beard` on the jaw.
 */
const CHARS = {
  // a young man in a dark hoodie (hood down), a backpack, jeans rolled at the ankle and dirty white sneakers; messy dark hair
  denis: { h: 1.75, w: 1.0, seed: 11, skin: [196, 150, 120], hair: [30, 22, 18], hairHi: [78, 58, 44], eye: [74, 46, 28], lip: [156, 92, 82], hairline: 0.2, stubble: true, expr: { tilt: 1, crease: true, smirk: true },
    top: [48, 52, 64], top2: [28, 30, 38], string: [214, 210, 200], pants: [60, 80, 116], pants2: [36, 50, 78], stitch: [178, 130, 64],
    shoe: [216, 214, 206], shoe2: [160, 158, 152], sole: [64, 60, 58], lace: [236, 236, 230], pack: [116, 40, 34], pack2: [70, 22, 20], strap: [36, 36, 40] },
  // a young woman in a burgundy leather jacket, a first-aid bag on a strap, dark trousers and tall boots; long brown hair
  bianca: { h: 1.69, w: 0.92, seed: 23, skin: [214, 172, 142], hair: [92, 54, 30], hairHi: [156, 102, 60], eye: [84, 100, 54], lip: [168, 62, 70], hairline: 0.18, fem: true, expr: { tilt: -1, frown: true, blush: 0.1 },
    top: [122, 28, 38], top2: [72, 14, 22], pants: [42, 42, 50], pants2: [24, 24, 30], stitch: [70, 70, 80],
    shoe: [56, 38, 28], shoe2: [32, 22, 16], sole: [22, 18, 16], lace: [60, 44, 30], bag: [92, 102, 72], bag2: [56, 62, 44], strap: [62, 68, 48], metal: [188, 180, 160] },
  // a small young woman: a short black bob with a fringe and a red clip, an oversized pale-yellow cardigan over a white
  // collar and a red bow, a pleated plaid skirt, dark tights, black shoes with a strap
  emy: { h: 1.62, w: 0.88, seed: 37, skin: [230, 196, 168], hair: [20, 18, 26], hairHi: [70, 68, 92], eye: [44, 32, 28], lip: [206, 112, 124], hairline: 0.22, fem: true, expr: { tilt: -1, wide: true, open: true, blush: 0.24 },
    top: [224, 206, 128], top2: [172, 152, 82], pants: [38, 36, 44], pants2: [22, 20, 28], shirt: [236, 236, 230], skirt: [56, 60, 98], skirt2: [128, 36, 44],
    shoe: [28, 24, 24], shoe2: [12, 10, 10], sole: [14, 12, 12], lace: [28, 24, 24], clip: [204, 46, 58], strap: [28, 24, 24] },
  // a big broad man: a green-and-brown flannel open over a grey tee, sleeves rolled, a shell bandolier across the chest,
  // a beard, a cap, cargo trousers, a belt with a brass buckle, laced work boots
  douglas: { h: 1.82, w: 1.2, seed: 53, skin: [152, 106, 78], hair: [44, 32, 24], hairHi: [100, 78, 56], eye: [96, 116, 126], lip: [122, 72, 62], hairline: 0, capShade: 0.3, beard: true, expr: { lift: 1, heavy: true, scar: true, crow: true },
    top: [74, 98, 62], top2: [108, 60, 36], tee: [130, 130, 134], pants: [108, 100, 74], pants2: [74, 68, 48], stitch: [140, 128, 90],
    shoe: [104, 70, 40], shoe2: [62, 40, 22], sole: [36, 28, 22], lace: [170, 150, 110], cap: [56, 64, 48], cap2: [30, 34, 26], belt: [46, 32, 22], brass: [200, 164, 84], shell: [156, 32, 30], strap: [70, 48, 30] },
};

/** corners of each face as [x, y, z] picks of from (0) / to (1): top-left, top-right, bottom-left (as the game reads them) */
const CORNERS = {
  north: [[1, 1, 0], [0, 1, 0], [1, 0, 0]], south: [[0, 1, 1], [1, 1, 1], [0, 0, 1]],
  east: [[1, 1, 1], [1, 1, 0], [1, 0, 1]], west: [[0, 1, 0], [0, 1, 1], [0, 0, 0]],
  up: [[0, 1, 0], [1, 1, 0], [0, 1, 1]], down: [[0, 0, 1], [1, 0, 1], [0, 0, 0]],
};
/** a face's width and height, as axes of the box */
const DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
const PPU = 10;   // texture pixels per model unit
const DIRT = [70, 58, 46];

function make(who) {
  const C = CHARS[who];
  const OUT = new URL(`../../src/assets/modelos/${who}.bbmodel`, import.meta.url);
  if (fs.existsSync(OUT) && !force) { console.error(`src/assets/modelos/${who}.bbmodel já existe; use --force para gerar por cima (apaga os ajustes feitos no Blockbench).`); return; }

  // ───────────── noise from positions, so a pattern reads the same on every face it crosses ─────────────
  const hash = (a, b, c = 0) => {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177) ^ Math.imul(C.seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  };
  const vnoise = (x, y, s = 0) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const gr = (c, q, a = 6, s = 0) => { const d = (hash(q.px, q.py, 90 + s) - 0.5) * a; return c.map((v) => v + d); };

  // ───────────── model: 16 units = 1 m; the front is north (−z); +x is the "esq" side ─────────────
  const elements = [], boxes = [], id = () => crypto.randomUUID(), r2 = (v) => Math.round(v * 1000) / 1000;
  const bone = (name, origin) => ({ name, origin: origin.map(r2), rotation: [0, 0, 0], color: 0, uuid: id(), export: true, mirror_uv: false, isOpen: false, locked: false, visibility: true, autouv: 0, children: [] });
  const sub = (parent, name, origin) => { const b = bone(name, origin); parent.children.push(b); return b; };
  /** a box centred on x and z, its base at y0, painted with `mat`; over = { north: 'face' } paints a face with another; rot = degrees about its centre */
  const box = (parent, name, [cx, y0, cz], w, h, d, mat, over = {}, rot = null) => {
    const from = [cx - w / 2, y0, cz - d / 2].map(r2), to = [cx + w / 2, y0 + h, cz + d / 2].map(r2);
    const el = { name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from, to, autouv: 0, color: 0, origin: rot ? [cx, y0 + h / 2, cz].map(r2) : [...parent.origin], faces: {}, type: 'cube', uuid: id() };
    if (rot) el.rotation = rot.map(r2);
    elements.push(el); parent.children.push(el.uuid); boxes.push({ el, mat, over, from, to, k: boxes.length });
  };

  // the joints, for a 1.75 m body, scaled to this one's height; widths scaled by how broad they are
  const S = C.h / 1.75, W = C.w, j = (v) => v * S;
  const ANKLE = j(1), KNEE = j(7.6), HIP = j(14.6), WAIST = j(15.2), CHEST = j(19.4), NECK = j(23.6), SHOULDER = j(22.7), ELBOW = j(18.4), WRIST = j(14.0), TOP = j(28);
  const sideName = (m) => (m > 0 ? 'esq' : 'dir');

  // ── hips and skirt ──
  const quadril = bone('quadril', [0, HIP, 0]);
  box(quadril, 'quadril', [0, HIP - j(1.6), 0], 5.4 * W, j(2.4), 3.2 * W, 'pants');
  if (who === 'bianca' || who === 'douglas') {
    box(quadril, 'cinto', [0, HIP, 0], 5.6 * W, WAIST - HIP + j(0.05), 3.4 * W, 'belt');
    box(quadril, 'fivela', [0, HIP + j(0.05), -1.7 * W - 0.07], 1.0, WAIST - HIP - j(0.05), 0.14, 'buckle');
  }
  if (who === 'emy') {
    box(quadril, 'saia', [0, HIP - j(3.0), 0], 6.2 * W, j(3.0), 4.0 * W, 'skirt');
    box(quadril, 'saia_barra', [0, HIP - j(4.3), 0], 6.7 * W, j(1.5), 4.5 * W, 'skirt');
  }
  if (who === 'bianca') {
    // the first-aid bag, behind her left hip, a red cross on it
    box(quadril, 'bolsa', [2.1 * W, HIP - j(2.0), 2.2 * W], 2.8, j(2.4), 1.3, 'bag', { south: 'bagCross', east: 'bagCross' });
    box(quadril, 'bolsa_tampa', [2.1 * W, HIP + j(0.1), 2.2 * W], 2.9, j(0.6), 1.4, 'bag2');
  }

  // ── trunk ──
  const tronco = sub(quadril, 'tronco', [0, WAIST, 0]);
  const emy = who === 'emy';
  const BW = emy ? 6.6 * W : 5.6 * W, BD = emy ? 4.2 * W : 3.3 * W, PW = emy ? 6.6 * W : 6.4 * W, PD = emy ? 3.9 * W : 3.6 * W;
  const longTop = emy ? j(2.0) : who === 'denis' ? j(0.6) : 0;   // the cardigan and the hoodie come down over the hips
  box(tronco, 'barriga', [0, WAIST - longTop, 0], BW, CHEST - WAIST + longTop, BD, 'top', { north: 'topFront' });
  const peito = sub(tronco, 'peito', [0, CHEST, 0]);
  box(peito, 'peito', [0, CHEST, 0], PW, NECK - CHEST - j(0.6), PD, 'top', { north: 'topFront' });
  box(peito, 'ombros', [0, NECK - j(1.4), 0], PW + 1.0 * W, j(1.0), PD - 0.1, 'top');
  const FB = -BD / 2, FP = -PD / 2;   // the front of the belly and of the chest

  if (who === 'denis') {
    box(tronco, 'barra', [0, WAIST - longTop - 0.05, 0], BW + 0.15, j(0.7), BD + 0.15, 'rib');
    box(tronco, 'bolso', [0, WAIST - j(0.1), FB - 0.08], 4.0 * W, j(2.0), 0.16, 'top', { north: 'pocket' });
    box(peito, 'capuz_gola', [0, NECK - j(1.0), 0.25], 4.8 * W, j(1.1), PD + 0.3, 'top', { up: 'hoodIn' });
    box(peito, 'capuz', [0, NECK - j(2.2), -FP + 0.5], 4.6 * W, j(2.4), 1.0, 'top');
    for (const m of [1, -1]) box(peito, `cordao_${sideName(m)}`, [m * 0.75, NECK - j(3.6), FP - 0.12], 0.22, j(2.8), 0.2, 'string');
    // the backpack: on his back, its straps over the shoulders and down the chest
    box(peito, 'mochila', [0, CHEST - j(2.8), -FP + 0.6], 4.4 * W, j(4.6), 1.1, 'pack', { south: 'packBack' });
    box(peito, 'mochila_bolso', [0, CHEST - j(2.4), -FP + 1.28], 3.2 * W, j(2.2), 0.3, 'pack', { south: 'packPocket' });
    for (const m of [1, -1]) {
      box(peito, `alca_${sideName(m)}`, [m * 2.6 * W, CHEST - j(0.8), FP - 0.08], 0.65, j(4.2), 0.16, 'strap');
      box(peito, `alca_ombro_${sideName(m)}`, [m * 2.6 * W, NECK - j(0.45), 0.1], 0.65, j(0.3), PD + 0.3, 'strap');
    }
  }
  if (who === 'bianca') {
    box(tronco, 'barra', [0, WAIST - j(0.2), 0], BW + 0.15, j(0.6), BD + 0.15, 'topDark');
    for (const m of [1, -1]) box(tronco, `bolso_${sideName(m)}`, [m * 1.5 * W, WAIST + j(1.6), FB - 0.06], 1.6, j(0.35), 0.12, 'topDark', {}, [0, 0, m * 12]);
    box(peito, 'gola', [0, NECK - j(1.0), 0.1], 4.6 * W, j(1.2), PD + 0.3, 'topDark', { up: 'collarIn' });
    for (const m of [1, -1]) box(peito, `lapela_${sideName(m)}`, [m * 1.0 * W, NECK - j(2.4), FP - 0.06], 1.1, j(2.0), 0.12, 'topDark', {}, [0, 0, m * 18]);
    // the bag's strap, from her right shoulder across to her left hip, front and back
    for (const z of [FP - 0.12, -FP + 0.12]) box(peito, z < 0 ? 'alca_frente' : 'alca_costas', [0.2, CHEST - j(1.6), z], 0.6, j(8.4), 0.16, 'strap', {}, [0, 0, -38]);
  }
  if (emy) {
    box(tronco, 'barra', [0, WAIST - longTop - 0.05, 0], BW + 0.15, j(0.6), BD + 0.15, 'rib');
    for (const m of [1, -1]) box(tronco, `bolso_${sideName(m)}`, [m * 1.9 * W, WAIST - j(1.2), FB - 0.08], 1.9, j(1.7), 0.16, 'top', { north: 'pocketKnit' });
    // buttons down the front, the white collar's points, the red bow
    for (const [k, y] of [WAIST - j(1.0), WAIST + j(0.6), WAIST + j(2.2), CHEST + j(0.6), CHEST + j(2.2)].entries()) box(y < CHEST ? tronco : peito, `botao_${k}`, [0.35, y, (y < CHEST ? FB : FP) - 0.07], 0.42, 0.42, 0.14, 'button');
    for (const m of [1, -1]) box(peito, `gola_${sideName(m)}`, [m * 0.75, NECK - j(1.3), FP - 0.06], 1.3, j(0.8), 0.14, 'shirt', {}, [0, 0, m * -24]);
    box(peito, 'gola', [0, NECK - j(0.9), 0.1], 4.0 * W, j(0.9), PD + 0.2, 'shirt');
    box(peito, 'laco', [0, NECK - j(1.6), FP - 0.18], 1.3, 0.6, 0.22, 'ribbon');
  }
  if (who === 'douglas') {
    for (const [b, y0, h, z] of [[tronco, WAIST, CHEST - WAIST, FB], [peito, CHEST, NECK - CHEST - j(0.6), FP]]) for (const m of [1, -1])
      box(b, `vista_${b === tronco ? 'baixo' : 'cima'}_${sideName(m)}`, [m * 1.35, y0, z - 0.06], 0.5, h, 0.12, 'top');
    for (const m of [1, -1]) {
      box(peito, `bolso_peito_${sideName(m)}`, [m * 2.4 * W, CHEST + j(0.9), FP - 0.07], 1.5, j(1.5), 0.14, 'top');
      box(peito, `aba_peito_${sideName(m)}`, [m * 2.4 * W, CHEST + j(2.2), FP - 0.12], 1.6, j(0.45), 0.18, 'topDark');
    }
    box(peito, 'gola', [0, NECK - j(0.9), 0.2], 4.8 * W, j(1.0), PD + 0.25, 'topDark', { up: 'collarIn' });
    // the shell bandolier: over his right shoulder, across the chest and the belly down to his left hip, front and back;
    // one piece on the chest, one on the belly, so it lies flat on each as he bends
    {
      const top = [-2.6 * W, NECK - j(0.4)], bot = [2.4 * W, HIP + j(0.2)], at = (y) => top[0] + (bot[0] - top[0]) * (top[1] - y) / (top[1] - bot[1]);
      const tilt = Math.atan2(bot[0] - top[0], top[1] - bot[1]) * 180 / Math.PI;
      for (const [b, ya, yb, zf] of [[peito, top[1], CHEST, FP], [tronco, CHEST, bot[1], FB]]) {
        const xa = at(ya), xb = at(yb), len = Math.hypot(xa - xb, ya - yb), cx = (xa + xb) / 2, cy = (ya + yb) / 2;
        for (const z of [zf - 0.13, -zf + 0.13]) box(b, 'bandoleira_' + (b === peito ? 'peito' : 'barriga') + (z < 0 ? '_frente' : '_costas'), [cx, cy - len / 2, z], 1.1, len, 0.22, 'bandolier', {}, [0, 0, tilt]);
      }
      box(peito, 'bandoleira_ombro', [top[0], NECK - j(0.4), 0], 1.1, 0.22, PD + 0.48, 'bandolier', { up: 'strap', north: 'strap', south: 'strap' });
    }
  }

  // ── head ──
  const cabeca = sub(peito, 'cabeca', [0, NECK, 0]);
  const HW = 4.2 * Math.min(1.08, Math.max(0.94, W)), HD = 4.4, HT = TOP, HF = -HD / 2;
  const faceH = TOP - NECK - j(0.6);
  box(cabeca, 'pescoco', [0, NECK - j(0.4), 0], 2.0 * W, j(1.2), 2.0 * W, 'skin');
  box(cabeca, 'cabeca', [0, TOP - faceH, 0], HW, faceH, HD, 'skin', { north: 'face', up: 'hair', south: 'hair' });
  const ears = () => { for (const m of [1, -1]) box(cabeca, `orelha_${sideName(m)}`, [m * (HW / 2 + 0.12), TOP - faceH * 0.68, 0.3], 0.25, j(1.1), 0.9, 'skin'); };
  if (who === 'denis') {
    ears();
    box(cabeca, 'cabelo', [0, HT - j(1.0), 0.15], HW + 0.5, j(1.5), HD + 0.4, 'hair');
    box(cabeca, 'cabelo_nuca', [0, NECK + j(1.4), -HF + 0.1], HW + 0.4, HT - NECK - j(1.6), 0.6, 'hair');
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${sideName(m)}`, [m * (HW / 2 + 0.15), HT - j(1.8), 0.5], 0.4, j(1.2), HD - 0.8, 'hair');
    // messy tufts on top, a couple falling on his forehead
    for (const [k, [x, z, w, d, h, rx, rz]] of [[-1.2, -1.5, 1.6, 1.4, 0.8, -14, 10], [0.6, -1.7, 1.8, 1.2, 0.7, -20, -8], [1.5, -0.4, 1.3, 1.8, 0.7, 0, -16],
      [-1.5, 0.5, 1.4, 1.8, 0.8, 0, 14], [0.2, 1.0, 2.0, 1.6, 0.9, 10, 0], [-0.3, -0.3, 1.7, 1.6, 0.7, 0, 5]].entries())
      box(cabeca, `mecha_${k}`, [x, HT + j(0.25), z], w, h, d, 'hair', {}, [rx, 0, rz]);
    box(cabeca, 'franja_0', [-0.9, HT - j(1.05), HF - 0.25], 1.6, 1.0, 0.5, 'hair', {}, [-8, 0, 12]);
    box(cabeca, 'franja_1', [0.8, HT - j(0.95), HF - 0.25], 1.4, 0.9, 0.5, 'hair', {}, [-8, 0, -10]);
  } else if (who === 'bianca') {
    box(cabeca, 'cabelo', [0, HT - j(0.7), 0.1], HW + 0.5, j(1.3), HD + 0.4, 'hair');
    for (const m of [1, -1]) box(cabeca, `franja_${sideName(m)}`, [m * (HW / 4 + 0.15), HT - j(1.15), HF - 0.2], HW / 2 + 0.3, j(0.85), 0.5, 'hair', {}, [0, 0, m * 12]);
    box(cabeca, 'cabelo_costas', [0, NECK - j(4.0), -HF + 0.15], HW + 0.6, HT - NECK + j(3.3), 0.7, 'hair');
    box(cabeca, 'cabelo_ponta', [0, NECK - j(5.3), -HF + 0.3], HW - 0.4, j(1.5), 0.6, 'hair', {}, [8, 0, 0]);
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${sideName(m)}`, [m * (HW / 2 + 0.25), NECK - j(0.6), 0.3], 0.6, HT - NECK - j(0.1), HD - 0.4, 'hair');
    // two locks in front of her shoulders
    for (const m of [1, -1]) box(peito, `mecha_frente_${sideName(m)}`, [m * (HW / 2 - 0.1), NECK - j(3.4), FP - 0.25], 1.0, j(3.2), 0.5, 'hair', {}, [0, 0, m * 5]);
  } else if (emy) {
    box(cabeca, 'cabelo', [0, HT - j(0.9), 0.1], HW + 0.7, j(1.6), HD + 0.6, 'hair');
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${sideName(m)}`, [m * (HW / 2 + 0.3), NECK + j(0.2), 0.0], 0.7, HT - NECK - j(0.4), HD + 0.4, 'hair');
    box(cabeca, 'cabelo_nuca', [0, NECK + j(0.2), -HF + 0.25], HW + 0.6, HT - NECK - j(0.4), 0.7, 'hair');
    // a blunt fringe, in three uneven pieces, over her brows
    for (const [k, [x, w, h]] of [[-1.25, 1.6, 0.7], [0.05, 1.5, 0.85], [1.3, 1.5, 0.65]].entries()) box(cabeca, `franja_${k}`, [x, HT - j(0.2) - j(h), HF - 0.2], w, j(h), 0.5, 'hair');
    box(cabeca, 'presilha', [-(HW / 2 + 0.7), HT - j(1.7), -0.9], 0.25, 0.5, 1.3, 'clip');
  } else {
    ears();
    box(cabeca, 'bone', [0, HT - j(0.9), 0.1], HW + 0.5, j(1.6), HD + 0.5, 'cap', { north: 'capFront' });
    box(cabeca, 'bone_botao', [0, HT + j(0.7), 0.1], 0.6, 0.12, 0.6, 'cap');
    box(cabeca, 'aba', [0, HT - j(1.0), HF - 1.3], HW + 0.3, 0.35, 2.6, 'cap', { up: 'brim', down: 'brimUnder' }, [-6, 0, 0]);
    box(cabeca, 'cabelo_nuca', [0, NECK + j(1.2), -HF + 0.05], HW + 0.3, j(2.0), 0.5, 'hair');
    for (const m of [1, -1]) box(cabeca, `cabelo_lado_${sideName(m)}`, [m * (HW / 2 + 0.1), HT - j(2.6), 0.9], 0.3, j(1.6), HD - 1.8, 'hair');
    // the beard: chin, jaw and moustache, standing off the face
    const mouthY = TOP - faceH * 0.8;
    box(cabeca, 'barba', [0, NECK + j(0.1), HF + 0.9], HW + 0.3, mouthY - NECK - j(0.1) - 0.12, 2.0, 'beard');
    for (const m of [1, -1]) box(cabeca, `barba_${sideName(m)}`, [m * (HW / 2 + 0.08), NECK + j(0.3), -0.2], 0.3, j(1.9), HD - 1.8, 'beard');
    box(cabeca, 'bigode', [0, mouthY + 0.1, HF - 0.1], 2.2, 0.3, 0.3, 'beard');
  }

  // ── arms and legs ──
  let maoDir = null;
  for (const [s, m] of [['esq', 1], ['dir', -1]]) {
    const ax = m * 4.3 * W, aw = 1.9 * W;
    const braco = sub(peito, `braco_${s}`, [ax, SHOULDER, 0]);
    box(braco, `braco_${s}`, [ax, ELBOW, 0], aw, SHOULDER - ELBOW + j(0.6), aw + 0.1, 'top');
    const ante = sub(braco, `antebraco_${s}`, [ax, ELBOW, 0]);
    // Emy's sleeves come down over her hands; Douglas has his rolled up
    const cuff = { emy: WRIST - j(1.0), douglas: ELBOW - j(1.6), bianca: WRIST + j(0.5), denis: WRIST }[who];
    box(ante, `manga_${s}`, [ax, cuff, 0], aw - 0.05, ELBOW - cuff, aw, 'top');
    if (cuff > WRIST + 0.01) box(ante, `antebraco_${s}`, [ax, WRIST, 0], aw - 0.4, cuff - WRIST, aw - 0.3, who === 'douglas' ? 'skinHairy' : 'skin');
    if (who === 'denis' || emy) box(ante, `punho_${s}`, [ax, emy ? cuff : WRIST, 0], aw + 0.1, j(0.7), aw + 0.15, 'rib');
    if (who === 'bianca') box(ante, `punho_${s}`, [ax, cuff, 0], aw + 0.1, j(0.55), aw + 0.15, 'topDark');
    if (who === 'douglas') {
      box(ante, `dobra_${s}`, [ax, cuff - j(0.15), 0], aw + 0.15, j(0.9), aw + 0.2, 'topDark');
      if (s === 'esq') box(ante, 'relogio', [ax, WRIST + j(0.35), 0], aw - 0.25, j(0.45), aw - 0.15, 'watch');
    }
    const mao = sub(ante, `mao_${s}`, [ax, WRIST, 0]);
    box(mao, `mao_${s}`, [ax, WRIST - j(1.9), 0], aw - 0.3, j(1.9), aw - 0.2, 'hand');
    box(mao, `polegar_${s}`, [ax - m * (aw / 2 - 0.45), WRIST - j(1.3), -(aw - 0.2) / 2 - 0.15], 0.5, j(0.9), 0.4, 'skin');
    if (s === 'dir') maoDir = mao;

    const lx = m * 1.45 * W, lw = 2.3 * W;
    const perna = sub(quadril, `perna_${s}`, [lx, HIP, 0]);
    box(perna, `coxa_${s}`, [lx, KNEE, 0], lw, HIP - KNEE - j(0.8), lw + 0.1, 'pants');
    if (who === 'douglas') box(perna, `bolso_${s}`, [lx + m * (lw / 2 + 0.25), KNEE + j(1.8), 0], 0.5, j(2.6), 1.8, 'pants', { east: 'cargoPocket', west: 'cargoPocket' });
    const canela = sub(perna, `canela_${s}`, [lx, KNEE, 0]);
    box(canela, `canela_${s}`, [lx, ANKLE + j(0.4), 0], lw - 0.2, KNEE - ANKLE - j(0.4), lw - 0.1, 'pants');
    if (who === 'denis') box(canela, `barra_${s}`, [lx, ANKLE + j(0.3), 0], lw, j(0.7), lw + 0.1, 'pantsRoll');
    if (who === 'bianca') {
      box(canela, `bota_cano_${s}`, [lx, ANKLE, 0], lw + 0.1, j(4.0), lw + 0.2, 'shoe');
      box(canela, `bota_tira_${s}`, [lx, ANKLE + j(2.8), 0], lw + 0.25, j(0.4), lw + 0.35, 'bootStrap');
    }
    if (who === 'douglas') box(canela, `bota_cano_${s}`, [lx, ANKLE, 0], lw + 0.1, j(2.2), lw + 0.2, 'shoe', { north: 'bootFront' });
    const pe = sub(canela, `pe_${s}`, [lx, ANKLE, 0]);
    box(pe, `sola_${s}`, [lx, 0, -0.75], lw + 0.25, 0.4, lw + 1.85, 'sole');
    box(pe, `sapato_${s}`, [lx, 0.4, -0.7], lw + 0.05, ANKLE + j(0.5) - 0.4, lw + 1.6, 'shoe', { up: 'shoeTop', north: 'shoeToe' });
  }

  // the shotgun: gripped in the right hand, pointing forward (−z), the stock running back along the forearm.
  // `arma_apoio` marks the fore-end, where the left hand holds it.
  const GX = -4.3 * W, GY = WRIST - j(1.0);
  const arma = sub(maoDir, 'arma', [GX, GY, 0]);
  box(arma, 'arma_coronha', [GX, GY - 1.0, 3.1], 0.9, 1.6, 4.2, 'wood');
  box(arma, 'arma_soleira', [GX, GY - 1.05, 5.35], 0.95, 1.7, 0.3, 'rubber');
  box(arma, 'arma_punho', [GX, GY - 0.6, 0.4], 0.8, 1.1, 1.6, 'wood');
  box(arma, 'arma_corpo', [GX, GY - 0.2, -1.4], 1.05, 1.2, 2.4, 'steelEngr');
  box(arma, 'arma_guarda', [GX, GY - 0.7, -0.5], 0.3, 0.5, 1.2, 'steel');
  for (const k of [-1, 1]) box(arma, `arma_cano_${k > 0 ? 'esq' : 'dir'}`, [GX + k * 0.24, GY + 0.35, -6.8], 0.48, 0.5, 9.6, 'steel');
  box(arma, 'arma_telha', [GX, GY - 0.2, -5.0], 0.9, 0.55, 3.6, 'woodCheck');
  box(arma, 'arma_mira', [GX, GY + 0.85, -11.4], 0.2, 0.18, 0.25, 'brass');
  sub(arma, 'arma_apoio', [GX, GY, -3.6]);

  // ───────────── the painters: q = the pixel (face, x, y, its world spot gx/gy along the face, px/py as pixel ids) ─────────────
  const MAT = {};
  /** cloth: `a` with soft vertical folds of `b` (or a pattern, folded darker), a little grime */
  const cloth = (a, b, o = {}) => (q) => {
    const base = o.pat ? o.pat(q) : a, fk = Math.max(0, vnoise(q.gx * 0.9, q.gy * 0.3, o.s ?? 1) - 0.52) * 1.7;
    let c = mix(base, o.pat ? darken(base, 0.35) : b, fk);
    if (hash(q.px, q.py, 7) < (o.dirt ?? 0.025)) c = mix(c, DIRT, 0.3);
    return gr(c, q, o.g ?? 7);
  };
  const vertical = (q) => q.f !== 'up' && q.f !== 'down';
  MAT.skin = (q) => gr(mix(C.skin, darken(C.skin, 0.3), vnoise(q.gx * 1.5, q.gy * 1.5, 21) * 0.22), q, 4);
  MAT.skinHairy = (q) => { const c = MAT.skin(q); return hash(q.px, q.py, 22) < 0.1 ? mix(c, C.hair, 0.22) : c; };
  MAT.hand = (q) => {
    let c = MAT.skin(q);
    if (vertical(q) && q.v > 0.5) { if (q.v > 0.6 && mod(q.x, 2) === 1) c = darken(c, 0.14); if (Math.abs(q.v - 0.55) < 0.06) c = darken(c, 0.1); }
    return q.f === 'down' ? mix(c, lighten(C.skin, 0.2), 0.4) : c;
  };
  const hairOf = (base, hi) => (q) => {
    const streak = vnoise(q.px * 0.5, q.py * 0.08, 12), col = hash(q.px, 3, 11);
    let c = mix(base, hi, Math.max(0, streak - 0.55) * 2.2);
    if (col < 0.25) c = darken(c, 0.3);
    return gr(c, q, 6);
  };
  MAT.hair = hairOf(C.hair, C.hairHi);
  MAT.beard = (q) => { const c = MAT.hair(q); return hash(q.px, q.py, 31) < 0.3 ? darken(c, 0.25) : c; };

  // the face: hairline (or the cap's shadow), brows, eyes with iris, pupil and glint, the nose, the mouth, the jaw
  MAT.face = (q) => {
    const { x, y, W: w, H: h } = q, sx = Math.min(x, w - 1 - x), dc = (w - 1) / 2 - sx, left = x < w / 2;   // sx mirrored from the sides; dc from the middle
    const shade = (c, k) => mix(c, [70, 34, 30], k), fem = !!C.fem;
    // the expression: tilt > 0 brows down at the middle (determined), < 0 up (worried); lift lowers the brows; wide eyes;
    // heavy lids; smirk, frown or an open mouth; a scar; crow's feet; blush
    const E = C.expr ?? {}, R = E.wide ? 4 : 3;
    // the features fill the face: eyes 8 px wide with 3 rows of white, a 3 px iris, brows 10 px, the mouth 10 px
    const ei = Math.floor(w / 2) - 11, ey = Math.round(h * 0.4), by = ey - 3 + (E.lift ?? 0) - (E.wide ? 1 : 0), ny = Math.round(h * 0.66), my = Math.round(h * 0.79);
    const ex = sx - ei;   // column within the eye, 0..7 from its outer corner
    if (C.hairline > 0 && y < Math.round(h * C.hairline) + (hash(x, 1, 61) < 0.35 ? 1 : 0)) return MAT.hair(q);
    let c = MAT.skin(q);
    if (C.capShade && y < Math.round(h * C.capShade)) c = shade(c, 0.32);
    if (sx < 3) c = shade(c, 0.2 - sx * 0.06);
    if (y >= h - 2) c = shade(c, 0.1);
    // an old scar down through the left brow and onto the cheek
    if (E.scar && left && y >= by - 3 && y <= ey + R + 6 && !(y >= ey && y <= ey + R) && Math.abs((x - (ei + 2)) - (y - (by - 3)) * 0.5) < 0.6) return mix(c, [190, 116, 104], 0.65);
    // brows, tilted by the expression
    const brow = mix(C.hair, [0, 0, 0], 0.2), br = y - Math.round((E.tilt ?? 0) * (ex - 3.5) / 3);
    if (ex >= -1 && ex <= 8) {
      if (br === by && ex >= 1 && ex <= 7) return fem ? mix(c, brow, 0.55) : brow;
      if (br === by + 1) return fem ? mix(brow, c, 0.1) : brow;
      if (!fem && br === by + 2 && ex >= 4) return mix(brow, c, 0.35);
    }
    if (E.crease && dc < 1 && y >= by && y <= by + 3) c = shade(c, 0.22);
    // eyes: the lid, the white, the iris, the pupil, a glint
    const lid = mix(C.hair, [20, 12, 10], 0.5), inEye = ex >= 0 && ex <= 7;
    if (y === ey && ex >= -1 && ex <= 7) return lid;
    if (fem && ((y === ey - 1 && ex === -1) || (y === ey && ex === -2))) return lid;   // lashes
    if (y > ey && y <= ey + R && inEye) {
      if (E.heavy && y === ey + 1) return shade(mix(c, lid, 0.3), 0.15);   // the lid half down
      const iris = ex >= 3 && ex <= 5, top = E.heavy ? ey + 2 : ey + 1;
      if (iris && y <= ey + 3) {
        if (y === top && ex === 3) return lighten(C.eye, 0.6);
        if (ex === 4 && y <= ey + 2 && y >= top) return darken(C.eye, 0.7);
        return y === ey + 3 ? darken(C.eye, 0.15) : C.eye;
      }
      return y === ey + R ? [212, 204, 194] : [236, 230, 222];
    }
    if (y === ey + R + 1 && inEye) c = shade(c, 0.12);
    if (E.crow && ex === -2 && (y === ey + 1 || y === ey + 3)) c = shade(c, 0.25);
    // nose: a lit ridge, its sides, the tip, the nostrils and the shadow under it
    if (y > ey + 1 && y < ny - 1 && dc < 1) c = lighten(c, 0.07);
    if (y > ey + 2 && y < ny && dc >= 1 && dc < 2) c = shade(c, 0.12);
    if (y === ny - 1 && dc < 2) c = lighten(c, 0.1);
    if (y === ny && dc < 1) c = shade(c, 0.2);
    if (y === ny && dc >= 1 && dc < 3) c = shade(c, 0.45);
    if (y === ny && dc >= 3 && dc < 4) c = shade(c, 0.15);
    if (y === ny + 1 && dc < 3) c = shade(c, 0.12);
    // mouth
    let lips = false;
    if (E.open) {
      // an open mouth, a gasp
      if (y >= my && y <= my + 1 && dc < 2) { lips = true; c = y === my ? [44, 14, 18] : [70, 22, 26]; }
      else if (((y === my - 1 || y === my + 2) && dc < 3) || (y >= my && y <= my + 1 && dc < 3)) { lips = true; c = mix(c, C.lip, 0.8); }
    } else {
      // the line between the lips: straight, one corner up (smirk) or both down (frown)
      let line = y === my && dc < 5;
      if (E.smirk && left) line = (y === my && dc < 3) || (y === my - 1 && dc >= 3 && dc < 6);
      if (E.frown) line = (y === my && dc < 3.5) || (y === my + 1 && dc >= 3.5 && dc < 5.5);
      if (line) { lips = true; c = mix(C.lip, [40, 14, 14], fem ? 0.25 : 0.5); }
      else if (y === my - 1 && dc < 3.5) { lips = fem; c = fem ? mix(C.lip, c, 0.3) : shade(c, 0.06); }
      else if (y === my + 1 && dc < 3.5) { lips = true; c = mix(c, C.lip, fem ? 0.8 : 0.45); }
      if (E.smirk && left && y === my - 1 && dc >= 6 && dc < 7) c = shade(c, 0.22);   // the dimple
    }
    if (y === my + (E.open ? 3 : 2) && dc < 3) c = shade(c, 0.12);
    if (fem && y >= ey + R + 2 && y <= ey + R + 4 && ex >= -1 && ex <= 5) c = mix(c, [226, 110, 110], E.blush ?? 0.14);
    // stubble, or the beard
    if (C.stubble && !lips && (y > my + 1 || (y > ny + 1 && dc < 7) || (sx < 3 && y > ny)) && hash(x, y, 62) < 0.25) c = mix(c, C.hair, 0.15);
    if (C.beard && !lips && (y >= my - 1 || (sx < 5 && y > ey + R + 1))) return MAT.beard(q);
    return c;
  };

  // the gun
  MAT.steel = (q) => gr(mix([50, 52, 58], [124, 128, 136], (q.y === 0 ? 0.5 : 0) + (hash(q.px, q.py, 41) < 0.04 ? 0.6 : 0)), q, 5);
  MAT.steelEngr = (q) => { const c = MAT.steel(q); return (q.f === 'east' || q.f === 'west') && q.v > 0.25 && q.v < 0.75 && Math.sin(q.px * 1.3 + Math.sin(q.py * 1.1) * 2) > 0.85 ? lighten(c, 0.35) : c; };
  MAT.wood = (q) => { const g = Math.sin(q.py * 1.4 + vnoise(q.px * 0.2, q.py * 0.2, 42) * 5); return gr(mix([120, 74, 38], [64, 36, 18], (g > 0.5 ? 0.55 : 0) + (q.f === 'down' ? 0.2 : 0)), q, 7); };
  MAT.woodCheck = (q) => { const c = MAT.wood(q); return q.u > 0.15 && q.u < 0.85 && mod(q.px + q.py, 2) === 0 ? darken(c, 0.18) : c; };
  MAT.rubber = (q) => gr([30, 28, 28], q, 5);
  MAT.brass = (q) => gr(mix(C.brass ?? [200, 164, 84], [120, 90, 40], q.v * 0.4), q, 8);
  MAT.buckle = (q) => (q.u > 0.25 && q.u < 0.75 && q.v > 0.3 && q.v < 0.7 ? MAT.belt(q) : MAT.brass(q));
  MAT.belt = (q) => gr(vertical(q) && (q.y === 1 || q.y === q.H - 2) && mod(q.px, 2) === 0 ? lighten(C.belt ?? [44, 30, 22], 0.25) : C.belt ?? [44, 30, 22], q, 6);
  MAT.strap = (q) => gr(q.x === 0 || q.x === q.W - 1 ? darken(C.strap, 0.3) : mod(q.py, 2) ? C.strap : darken(C.strap, 0.1), q, 5);

  // shoes: the sole with its welt, the upper, laces on top, the toe
  MAT.sole = (q) => gr(vertical(q) && q.y === 0 ? lighten(C.sole, 0.25) : q.f === 'down' && mod(q.py, 3) === 0 ? darken(C.sole, 0.4) : C.sole, q, 5);
  MAT.shoe = cloth(C.shoe, C.shoe2, { s: 5, g: 6, dirt: 0.06 });
  MAT.shoeTop = (q) => {
    let c = MAT.shoe(q); const lu = Math.abs(q.u - 0.5);
    if (who === 'denis' || who === 'douglas') {
      if (q.v > 0.12 && q.v < 0.58 && lu < 0.26) { c = darken(C.shoe2, 0.15); if (mod(q.y, 2) === 0 && lu < 0.22) c = C.lace; else if (lu >= 0.2) c = darken(C.shoe2, 0.4); }
    } else if (emy) { if (q.v > 0.36 && q.v < 0.46) c = lu < 0.08 ? [170, 160, 120] : lighten(C.shoe, 0.12); }
    else if (q.v < 0.4 && Math.abs(lu - 0.25) < 0.04) c = darken(c, 0.3);
    return c;
  };
  MAT.shoeToe = (q) => { const c = MAT.shoe(q); return q.v > 0.55 ? (who === 'denis' ? gr([230, 228, 222], q, 4) : darken(c, 0.14)) : c; };
  MAT.bootFront = (q) => { const c = MAT.shoe(q), lu = Math.abs(q.u - 0.5); return lu < 0.22 && mod(q.y, 2) === 0 ? C.lace : lu < 0.26 ? darken(c, 0.3) : c; };
  MAT.bootStrap = (q) => { const c = gr(darken(C.shoe2, 0.2), q, 5); return q.f === 'north' && Math.abs(q.u - 0.5) < 0.12 ? gr(C.metal ?? [180, 170, 150], q, 8) : c; };

  if (who === 'denis') {
    MAT.top = cloth(C.top, C.top2);
    MAT.topFront = MAT.top;
    MAT.topDark = (q) => darken(MAT.top(q), 0.3);
    MAT.rib = (q) => { const c = MAT.top(q); return mod(q.px, 2) === 0 ? darken(c, 0.22) : c; };
    MAT.pocket = (q) => {
      let c = MAT.top(q); const e = Math.abs(q.u - 0.5);
      if (q.v > 0.15 && q.v < 0.9 && Math.abs(e - (0.32 + 0.12 * q.v)) < 0.035) c = darken(c, 0.55);   // the openings, slanting at both sides
      if (q.y === 1) c = lighten(c, 0.1);
      return c;
    };
    MAT.hoodIn = (q) => (q.u > 0.15 && q.u < 0.85 && q.v > 0.2 && q.v < 0.8 ? gr(darken(C.top2, 0.55), q, 4) : MAT.top(q));
    MAT.string = (q) => gr(q.v > 0.86 ? [150, 150, 150] : C.string, q, 5);
    MAT.pants = cloth(C.pants, C.pants2, { g: 8, dirt: 0.03, pat: (q) => {
      let c = mod(q.px + q.py, 4) === 0 ? mix(C.pants, C.pants2, 0.3) : C.pants;
      if ((q.f === 'east' || q.f === 'west') && q.x === Math.floor(q.W / 2) && mod(q.py, 3) !== 0) c = C.stitch;
      const kn = Math.abs(q.wy - KNEE); if (q.f === 'north' && kn < 1.6) c = lighten(c, (1.6 - kn) * 0.09);
      return c;
    } });
    MAT.pantsRoll = (q) => { const c = lighten(MAT.pants(q), 0.12); return vertical(q) && q.y === 1 && mod(q.px, 3) !== 0 ? C.stitch : c; };
    MAT.pack = cloth(C.pack, C.pack2, { s: 9, dirt: 0.04 });
    MAT.packBack = (q) => (Math.abs(q.v - 0.14) < 0.03 && q.u > 0.08 && q.u < 0.92 ? (mod(q.x, 2) ? [160, 160, 164] : [90, 90, 96]) : MAT.pack(q));
    MAT.packPocket = (q) => (q.y === 1 && q.u > 0.08 && q.u < 0.92 ? (mod(q.x, 2) ? [160, 160, 164] : [90, 90, 96]) : Math.abs(q.u - 0.5) < 0.12 && Math.abs(q.v - 0.6) < 0.12 ? [210, 200, 170] : MAT.pack(q));
  }
  if (who === 'bianca') {
    // leather: creased, with worn, shinier patches
    MAT.top = (q) => { const n = vnoise(q.gx * 1.2, q.gy * 0.6, 51); let c = mix(C.top, C.top2, Math.max(0, 0.55 - n) * 1.6); if (n > 0.72) c = lighten(c, 0.12); if (hash(q.px, q.py, 52) < 0.05) c = darken(c, 0.15); return gr(c, q, 5); };
    MAT.topFront = (q) => { const c = MAT.top(q), z = Math.abs(q.gx); return z < 0.12 ? (mod(q.py, 2) ? [176, 176, 182] : [96, 96, 104]) : z < 0.3 ? darken(c, 0.25) : c; };
    MAT.topDark = (q) => darken(MAT.top(q), 0.28);
    MAT.collarIn = (q) => (q.u > 0.12 && q.u < 0.88 && q.v > 0.12 && q.v < 0.88 ? gr([190, 188, 182], q, 5) : MAT.topDark(q));
    MAT.pants = cloth(C.pants, C.pants2, { pat: (q) => ((q.f === 'east' || q.f === 'west') && q.x === Math.floor(q.W / 2) && mod(q.py, 3) !== 0 ? C.stitch : C.pants) });
    MAT.bag = cloth(C.bag, C.bag2, { s: 13, dirt: 0.05 });
    MAT.bag2 = (q) => darken(MAT.bag(q), 0.2);
    MAT.bagCross = (q) => {
      const du = Math.abs(q.u - 0.5), dv = Math.abs(q.v - 0.5);
      if (du < 0.3 && dv < 0.3) return (du < 0.09 && dv < 0.22) || (dv < 0.09 && du < 0.22) ? gr([194, 30, 34], q, 6) : gr([228, 224, 214], q, 5);
      return MAT.bag(q);
    };
  }
  if (emy) {
    // a chunky knit: columns of stitches, rows of loops
    MAT.top = (q) => { const a = mod(q.px, 4), b = mod(q.py, 2); let c = C.top; if (a === 0) c = mix(c, C.top2, 0.35); else if ((a === 1) !== (b === 0)) c = mix(c, C.top2, 0.12); return gr(c, q, 6); };
    MAT.topFront = (q) => (Math.abs(q.gx) < 0.3 ? gr(mix(C.top, C.top2, 0.45), q, 5) : MAT.top(q));
    MAT.topDark = (q) => darken(MAT.top(q), 0.2);
    MAT.rib = (q) => { const c = MAT.top(q); return mod(q.px, 2) === 0 ? darken(c, 0.18) : c; };
    MAT.pocketKnit = (q) => (q.y < 2 ? darken(MAT.top(q), 0.15) : MAT.top(q));
    MAT.skirt = (q) => {
      const a = mod(q.px, 10), b = mod(q.py, 10); let c = C.skirt;
      if (a === 0 || b === 0) c = mix(c, C.skirt2, 0.75); else if (a === 5 || b === 5) c = mix(c, [210, 210, 200], 0.22);
      if (vertical(q) && mod(q.px, 5) === 2) c = darken(c, 0.28);   // the pleats
      return gr(c, q, 5);
    };
    MAT.pants = cloth(C.pants, C.pants2, { g: 4, dirt: 0 });
    MAT.shirt = (q) => gr(q.y === q.H - 1 ? darken(C.shirt, 0.12) : C.shirt, q, 4);
    MAT.ribbon = (q) => gr(Math.abs(q.u - 0.5) < 0.15 ? darken(C.clip, 0.35) : C.clip, q, 5);
    MAT.button = (q) => gr(mod(q.x + q.y, 2) ? [124, 92, 60] : [96, 70, 44], q, 4);
    MAT.clip = (q) => gr(q.y === 0 ? lighten(C.clip, 0.3) : C.clip, q, 5);
    MAT.shoe = (q) => gr(vertical(q) && q.y === 1 ? lighten(C.shoe, 0.3) : C.shoe, q, 4);
  }
  if (who === 'douglas') {
    const plaid = (q) => {
      const a = mod(q.px, 14), b = mod(q.py, 14); let c = mix(C.top, C.top2, (a < 4 ? 0.5 : 0) + (b < 4 ? 0.5 : 0));
      if (a === 8 || b === 8) c = mix(c, [196, 170, 120], 0.3);
      if (a < 4 && b < 4) c = darken(c, 0.2);
      return c;
    };
    MAT.top = cloth(C.top, C.top2, { pat: plaid, dirt: 0.03 });
    MAT.tee = cloth(C.tee, darken(C.tee, 0.25), { g: 6 });
    MAT.topFront = (q) => (Math.abs(q.gx) < 1.15 ? MAT.tee(q) : MAT.top(q));
    MAT.topDark = (q) => darken(MAT.top(q), 0.2);
    MAT.collarIn = (q) => (q.u > 0.15 && q.u < 0.85 && q.v > 0.15 && q.v < 0.85 ? gr(darken(C.tee, 0.2), q, 5) : MAT.topDark(q));
    MAT.pants = cloth(C.pants, C.pants2, { dirt: 0.05 });
    MAT.cargoPocket = (q) => { let c = MAT.pants(q); if (q.v < 0.28) c = darken(c, 0.12); if (Math.abs(q.v - 0.28) < 0.04) c = darken(c, 0.35); if (q.v < 0.2 && Math.abs(q.u - 0.5) < 0.08) c = [62, 58, 42]; return c; };
    MAT.cap = cloth(C.cap, C.cap2, { s: 17 });
    MAT.capFront = (q) => {
      const du = Math.abs(q.u - 0.5), dv = Math.abs(q.v - 0.55);
      if (du < 0.22 && dv < 0.2) return du < 0.17 && dv < 0.14 ? gr([178, 156, 94], q, 6) : gr([124, 60, 40], q, 6);
      return MAT.cap(q);
    };
    MAT.brim = (q) => { const c = MAT.cap(q); return mod(q.py, 3) === 0 ? darken(c, 0.15) : c; };
    MAT.brimUnder = (q) => gr(darken(C.cap, 0.45), q, 4);
    MAT.bandolier = (q) => {
      let c = gr([72, 50, 32], q, 6); const seg = mod(q.py, 5);
      if ((q.f === 'north' || q.f === 'south') && seg > 0 && q.u > 0.1 && q.u < 0.9) c = q.u < 0.32 ? (seg === 1 ? lighten(C.brass, 0.2) : C.brass) : seg === 1 ? lighten(C.shell, 0.25) : seg === 4 ? darken(C.shell, 0.3) : C.shell;
      return c;
    };
    MAT.watch = (q) => (q.f === 'east' && Math.abs(q.u - 0.5) < 0.3 && Math.abs(q.v - 0.5) < 0.4 ? (q.x === Math.floor(q.W / 2) ? [40, 40, 40] : [206, 204, 190]) : gr([34, 32, 30], q, 4));
  }

  // ───────────── pack every face into the texture, then paint it ─────────────
  const FACES = ['north', 'east', 'south', 'west', 'up', 'down'];
  const rects = [];
  for (const b of boxes) for (const f of FACES) {
    const s = [b.to[0] - b.from[0], b.to[1] - b.from[1], b.to[2] - b.from[2]], [iw, ih] = DIMS[f];
    rects.push({ b, f, w: Math.max(1, Math.round(s[iw] * PPU)), h: Math.max(1, Math.round(s[ih] * PPU)) });
  }
  const order = [...rects].sort((a, b) => b.h - a.h || b.w - a.w);
  let TW = 128;
  for (;;) {
    let x = 0, y = 0, rowH = 0, ok = true;
    for (const r of order) {
      if (x + r.w > TW) { y += rowH; x = 0; rowH = 0; }
      if (r.w > TW || y + r.h > TW) { ok = false; break; }
      r.u = x; r.v = y; x += r.w; rowH = Math.max(rowH, r.h);
    }
    if (ok) break;
    TW *= 2; if (TW > 2048) throw new Error('textura cheia');
  }
  const px = new Uint8Array(TW * TW * 4), NOSHADE = new Set(['face']);
  for (const r of rects) {
    const { b, f } = r, ft = [b.from, b.to], cs = CORNERS[f].map(([ix, iy, iz]) => [ft[ix][0], ft[iy][1], ft[iz][2]]);
    const name = b.over[f] ?? b.mat, paint = MAT[name]; if (!paint) throw new Error(`${who}: pintura? ${name}`);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const u = (x + 0.5) / r.w, v = (y + 0.5) / r.h, wp = [0, 1, 2].map((i) => cs[0][i] + u * (cs[1][i] - cs[0][i]) + v * (cs[2][i] - cs[0][i]));
      const vert = f !== 'up' && f !== 'down', gx = f === 'east' || f === 'west' ? wp[2] : wp[0], gy = vert ? wp[1] : wp[2];
      const q = { f, x, y, W: r.w, H: r.h, u, v, wx: wp[0], wy: wp[1], wz: wp[2], gx, gy, px: Math.floor(gx * PPU), py: Math.floor(-gy * PPU), k: b.k };
      let c = paint(q);
      if (!NOSHADE.has(name)) {
        // lighter on top, darker underneath, a dark rim around every face: the blocks read as blocks
        let k = f === 'up' ? 1.06 : f === 'down' ? 0.62 : 1.04 - 0.1 * v;
        if (r.w > 2 && r.h > 2 && (x === 0 || y === 0 || x === r.w - 1 || y === r.h - 1)) k *= 0.84;
        c = c.map((t) => t * k);
      }
      const i = (r.u + x + (r.v + y) * TW) * 4; px[i] = clamp(c[0]); px[i + 1] = clamp(c[1]); px[i + 2] = clamp(c[2]); px[i + 3] = 255;
    }
    b.el.faces[f] = { uv: [r.u, r.v, r.u + r.w, r.v + r.h], texture: 0 };
  }

  const count = (n) => 1 + n.children.reduce((a, c) => a + (typeof c === 'string' ? 0 : count(c)), 0);
  const data = png(px, TW);
  const tex = { path: '', name: `${who}.png`, folder: '', namespace: '', id: '0', width: TW, height: TW, uv_width: TW, uv_height: TW, particle: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: false, uuid: id(), source: 'data:image/png;base64,' + data.toString('base64') };
  const model = {
    meta: { format_version: '4.10', model_format: 'free', box_uv: false },
    name: who, model_identifier: '', visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: TW, height: TW }, elements, outliner: [quadril], textures: [tex],
  };
  fs.mkdirSync(new URL('./', OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(model));
  console.log(`${who}.bbmodel: ${elements.length} cubos, ${count(quadril)} ossos, textura ${TW}×${TW} (${(data.length / 1024).toFixed(0)} KB)`);
}

for (const who of pick === 'todos' ? ALL : [pick]) make(who);
