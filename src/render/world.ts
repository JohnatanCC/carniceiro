import * as THREE from 'three';
import { GameMap, H, W, CEIL, SOLID, B_NONE, STEP, idx, isOpen, isSpiral, rampHeight, type SpiralRamp } from '../sim/map';
import { rng } from '../sim/rng';
import { GeoBuilder, bakedMat, makeLight, LightFn, V3 } from './builder';
import { Textures } from './textures';
import { Finish, FinishPart, wallFinish, floorFinish, DEFAULT_WALL, DEFAULT_FLOOR, DEFAULT_YARD, LOWER_H } from '../sim/finishes';
import { variantAt, type DecalDef } from '../sim/visual';
import { allDecals, decalHeight } from '../sim/decals';
import { decalById, decalKey, SURFACES } from './textureSet';
import { buildFurniture } from './furniture';
import { buildDecor } from './decor';

export interface World { group: THREE.Group; light: LightFn; mats: Record<string, THREE.Material>; dispose(): void }
/** The editor draws the same world without ceilings, under a flat light. `decals: false` leaves out the wear decals. */
export interface WorldOpts { light?: LightFn; ceilings?: boolean; decals?: boolean; exit?: boolean; furniture?: boolean; decor?: boolean }

const WALL_TEX = new Set<string>(SURFACES.filter((s) => s.kind === 'parede').map((s) => s.id));
/** Whether a material of the world is on the walls (the editor cuts those at the chosen height): wall surfaces and wall decals. */
export function isWallMat(key: string): boolean {
  if (key.startsWith('surf:')) return WALL_TEX.has(key.slice(5, key.lastIndexOf('_')));
  if (key.startsWith('decal:')) { const w = decalById(key.slice(6))?.where; return !!w && w !== 'chao' && w !== 'teto'; }
  return key === 'wall';
}

export function buildWorld(map: GameMap, tex: Textures, opts: WorldOpts = {}): World {
  const light = opts.light ?? makeLight(map);
  const names = ['wall', 'floor', 'ceil', 'yard', 'wood', 'metal', 'cabinet', 'concrete', 'cloth', 'dark', 'glass', 'board', 'paper', 'cork', 'red'] as const;
  const B = Object.fromEntries(names.map((n) => [n, new GeoBuilder(light)])) as Record<(typeof names)[number], GeoBuilder>;
  const seed = map.visual.seed;
  // surfaces: one builder + material per texture variant and tint in use ('surf:reboco_b:c4bea6')
  const surf = new Map<string, { b: GeoBuilder; map: string; tint: number }>();
  const surfB = (p: FinishPart, v: string): GeoBuilder => {
    const tint = p.tint ?? 0xffffff, key = `surf:${p.tex}_${v}:${tint.toString(16).padStart(6, '0')}`;
    if (!surf.has(key)) surf.set(key, { b: new GeoBuilder(light), map: `${p.tex}_${v}`, tint });
    return surf.get(key)!.b;
  };
  const finOf = (kind: 'wall' | 'floor', code: number, fallback: string): Finish =>
    kind === 'wall' ? wallFinish(code ? String.fromCharCode(code) : fallback) : floorFinish(code ? String.fromCharCode(code) : fallback);
  const decalB = new Map<string, GeoBuilder>();
  const dB = (id: string) => { if (!decalB.has(id)) decalB.set(id, new GeoBuilder(light)); return decalB.get(id)!; };
  const glow: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: THREE.Color }[] = [];
  const mats: Record<string, THREE.Material> = {
    wall: bakedMat({ map: tex.wall }), floor: bakedMat({ map: tex.floor }), ceil: bakedMat({ map: tex.ceil }), yard: bakedMat({ map: tex.yard }),
    wood: bakedMat({ map: tex.wood }), metal: bakedMat({ map: tex.metal }), cabinet: bakedMat({ map: tex.metal, color: 0xb9b4a2 }),
    concrete: bakedMat({ map: tex.concrete }), cloth: bakedMat({ map: tex.cloth }), dark: bakedMat({ map: tex.wood, color: 0x2a2623 }),
    glass: bakedMat({ map: tex.glass, transparent: true, alphaTest: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }),
    board: bakedMat({ map: tex.concrete, color: 0x3d5a46 }), paper: bakedMat({ map: tex.ceil, color: 0xcfc6ad }),
    cork: bakedMat({ map: tex.wood, color: 0xa8774a }), red: bakedMat({ map: tex.metal, color: 0x9a2a1e }),
  };
  const yardId = map.zones.find((z) => z.kind === 'yard')?.id ?? -2;
  /** A wall quad from (x0, z0) to (x1, z1), seen from its front; textures repeat every 2 m, measured from `base` (its floor) up. */
  const wallQuad = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, b: GeoBuilder, base = 0) => {
    const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
    const u0 = (dx * x0 + dz * z0) / 2, u1 = u0 + len / 2, v0 = (y0 - base) / 2, v1 = (y1 - base) / 2;
    b.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  };
  /** A wall face with its finish: the variant is picked per 2 m tile of the face, and a half wall is a dado up to LOWER_H. */
  const wallFace = (x0: number, z0: number, x1: number, z1: number, level: number, top: number, f: Finish) => {
    const base = level * H, dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0), face = dx === 1 ? 0 : dx === -1 ? 1 : dz === 1 ? 2 : 3;
    const v = variantAt(seed, 10 + level * 4 + face, Math.floor((dx * x0 + dz * z0) / 2 + 1e-6), dx ? z0 : x0);
    const cut = f.lower ? Math.min(top, base + LOWER_H) : base;
    if (f.lower) wallQuad(x0, z0, x1, z1, base, cut, surfB(f.lower, v), base);
    if (top > cut) wallQuad(x0, z0, x1, z1, cut, top, surfB(f, v), base);
  };
  const plain = wallFinish(DEFAULT_WALL);
  for (let level = 0; level < 2; level++) {
    const y0 = level * H;
    for (let cz = 0; cz < W; cz++) for (let cx = 0; cx < W; cx++) {
      if (!isOpen(map, level, cx, cz)) continue;
      const i = idx(cx, cz), ramp = map.ramp[i], yardCell = level === 0 && map.zoneOf[0][i] === yardId;
      if (!ramp) {
        surfB(finOf('floor', map.paint[level][i], yardCell ? DEFAULT_YARD : DEFAULT_FLOOR), variantAt(seed, level, cx >> 1, cz >> 1)).quad([cx, y0, cz + 1], [cx + 1, y0, cz + 1], [cx + 1, y0, cz], [cx, y0, cz], [[cx / 2, -(cz + 1) / 2], [(cx + 1) / 2, -(cz + 1) / 2], [(cx + 1) / 2, -cz / 2], [cx / 2, -cz / 2]]);
      }
      if (opts.ceilings !== false && !yardCell && !(ramp && level === 0)) {
        const y = y0 + CEIL;
        surfB({ tex: 'forro' }, variantAt(seed, 20 + level, cx >> 1, cz >> 1)).quad([cx, y, cz], [cx + 1, y, cz], [cx + 1, y, cz + 1], [cx, y, cz + 1], [[cx / 2, cz / 2], [(cx + 1) / 2, cz / 2], [(cx + 1) / 2, (cz + 1) / 2], [cx / 2, (cz + 1) / 2]]);
      }
      const top = yardCell ? 2 * H : y0 + H;
      // each face takes the finish painted on the solid cell behind it
      const wf = (nx: number, nz: number) => finOf('wall', nx >= 0 && nz >= 0 && nx < W && nz < W ? map.paint[level][idx(nx, nz)] : 0, DEFAULT_WALL);
      if (!isOpen(map, level, cx - 1, cz)) wallFace(cx, cz + 1, cx, cz, level, top, wf(cx - 1, cz));
      if (!isOpen(map, level, cx + 1, cz)) wallFace(cx + 1, cz, cx + 1, cz + 1, level, top, wf(cx + 1, cz));
      if (!isOpen(map, level, cx, cz - 1)) wallFace(cx, cz, cx + 1, cz, level, top, wf(cx, cz - 1));
      if (!isOpen(map, level, cx, cz + 1)) wallFace(cx + 1, cz + 1, cx, cz + 1, level, top, wf(cx, cz + 1));
      if (map.glass[level][i] && !ramp) B.glass.quad([cx, y0 + 0.02, cz + 1], [cx + 1, y0 + 0.02, cz + 1], [cx + 1, y0 + 0.02, cz], [cx, y0 + 0.02, cz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    // door lintels
    for (const { cx, cz } of map.doorways.filter((d) => d.level === level)) surfB(plain, 'a').box(cx + 0.5, y0 + (2.3 + H) / 2, cz + 0.5, 1, H - 2.3, 1, 0, 0.5);
    for (const w of map.windows) if (w.level === level) {
      surfB(plain.lower ?? plain, 'a').box(w.cx + 0.5, y0 + 0.475, w.cz + 0.5, 1, 0.95, 1, 0, 0.5);
      surfB(plain, 'a').box(w.cx + 0.5, y0 + (2.15 + H) / 2, w.cz + 0.5, 1, H - 2.15, 1, 0, 0.5);
      B.wood.box(w.cx + 0.5, y0 + 0.98, w.cz + 0.5, w.passX ? 1.04 : 1, 0.06, w.passX ? 1 : 1.04);
    }
  }
  // stairs
  /** a spiral: small columns stepped by the angle, and a wall with a rail wherever a step stands high over the landing */
  const spiral = (r: SpiralRamp, k: number) => {
    const n = 18, rise = H / n, sub = 4, s = 1 / sub;
    for (let cz = r.z0; cz <= r.z1; cz++) for (let cx = r.x0; cx <= r.x1; cx++) {
      if (map.ramp[idx(cx, cz)] !== k + 1) continue;
      for (let a = 0; a < sub; a++) for (let b = 0; b < sub; b++) {
        const x = cx + (a + 0.5) * s, z = cz + (b + 0.5) * s, top = Math.max(rise, Math.ceil(rampHeight(r, x, z) / rise - 1e-6) * rise);
        B.concrete.box(x, top / 2, z, s, top, s, 0, 0.5);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, nz = cz + dz;
        if (map.ramp[idx(nx, nz)] === k + 1 || !isOpen(map, 0, nx, nz)) continue;
        const ex = cx + 0.5 + dx * 0.5, ez = cz + 0.5 + dz * 0.5, h = rampHeight(r, ex, ez);
        if (h <= STEP) continue;
        B.concrete.box(ex, (h + 1) / 2, ez, dx ? 0.08 : 1, h + 1, dz ? 0.08 : 1, 0, 0.5);
      }
    }
  };
  for (const [k, r] of map.ramps.entries()) {
    if (isSpiral(r)) { spiral(r, k); continue; }
    const za = r.z0, zb = r.z1 + 1, edgeZ = r.closeZ, facesPlusZ = r.closeZ === r.z1 + 1;
    for (let cx = r.x0; cx <= r.x1; cx++) {
      const h0 = rampHeight(r, cx), h1 = rampHeight(r, cx + 1);
      B.concrete.quad([cx, h0, zb], [cx + 1, h1, zb], [cx + 1, h1, za], [cx, h0, za], [[cx, 0], [cx + 1, 0], [cx + 1, zb - za], [cx, zb - za]]);
      // closing wall under the ramp, seen from the ground-floor landing
      if (facesPlusZ) B.concrete.quad([cx, 0, edgeZ], [cx + 1, 0, edgeZ], [cx + 1, h1, edgeZ], [cx, h0, edgeZ], [[cx, 0], [cx + 1, 0], [cx + 1, h1], [cx, h0]]);
      else B.concrete.quad([cx + 1, 0, edgeZ], [cx, 0, edgeZ], [cx, h0, edgeZ], [cx + 1, h1, edgeZ], [[cx + 1, 0], [cx, 0], [cx, h0], [cx + 1, h1]]);
      // slab edge between ground ceiling and upper floor
      if (facesPlusZ) wallQuad(cx + 1, edgeZ, cx, edgeZ, CEIL, H, B.concrete); else wallQuad(cx, edgeZ, cx + 1, edgeZ, CEIL, H, B.concrete);
    }
    // steps over the ramp (the walk stays a smooth slope; a step is never more than one rise above it)
    const len = r.x1 + 1 - r.x0, n = Math.round(len / 0.5), run = len / n, rise = H / n;
    for (let k = 0; k < n; k++) {
      const xa = r.x0 + k * run, top = Math.max(rampHeight(r, xa), rampHeight(r, xa + run)), lowSide = r.rise === 1 ? xa : xa + run;
      B.concrete.box(xa + run / 2, top - rise / 2, (za + zb) / 2, run, rise, zb - za, 0, 0.5);
      B.dark.box(lowSide + (r.rise === 1 ? 0.015 : -0.015), top - 0.02, (za + zb) / 2, 0.03, 0.04, zb - za - 0.02); // worn nosing
    }
    // handrails on both sides, following the slope; posts where the side is open
    const slope = Math.atan2(H, len) * r.rise, railLen = Math.hypot(len, H);
    for (const [zr, open] of [[za + 0.07, isOpen(map, 0, r.x0 + 3, za - 1)], [zb - 0.07, isOpen(map, 0, r.x0 + 3, zb)]] as [number, boolean][]) {
      const m = new THREE.Matrix4().makeTranslation((r.x0 + r.x1 + 1) / 2, H / 2 + 0.92, zr).multiply(new THREE.Matrix4().makeRotationZ(slope));
      B.metal.add(new THREE.BoxGeometry(railLen, 0.05, 0.05), m);
      for (let k = 1; k < len; k += open ? 1.5 : 2.5) {
        const x = r.x0 + k, h = rampHeight(r, x);
        B.metal.box(x, h + 0.46, zr + (open ? 0 : (zr < (za + zb) / 2 ? -0.05 : 0.05)), 0.04, open ? 0.92 : 0.12, open ? 0.04 : 0.1);
      }
    }
    // railing on the upper floor (the top cell of the ramp stays open)
    const [ra, rb] = r.rise === -1 ? [r.x0 + 1.2, r.x1 + 1] : [r.x0, r.x1 - 0.2];
    B.dark.box((ra + rb) / 2, H + 0.5, edgeZ, rb - ra, 1.0, 0.08);
  }
  // furniture (search containers are dynamic now: objects/containers.ts); rubble stays here
  if (opts.furniture !== false) buildFurniture(map, B, rng(4242));
  if (opts.decor !== false) buildDecor(map, B, rng(5151));
  const R = rng(4242);
  for (const p of map.props) {
    const x = p.cx + 0.5, z = p.cz + 0.5, y = p.level * H;
    switch (p.kind) {
      case 'rubble':
        for (let k = 0; k < 5; k++) { const s = R.range(0.3, 0.75); B.concrete.box(x + R.range(-0.3, 0.3), y + s * 0.4 + R.range(0, 0.9), z + R.range(-0.3, 0.3), s, s * R.range(0.5, 1.1), s * R.range(0.6, 1.2), R.range(0, 3)); }
        B.concrete.box(x, y + 1.5, z, 1.02, 3.0 + R.range(0, 0.4), 1.02, 0, 0.7);
        if (R.next() < 0.5) B.wood.box(x + R.range(-0.2, 0.2), y + R.range(1.2, 2.6), z + R.range(-0.2, 0.2), 1.6, 0.12, 0.2, R.range(0, 3));
        break;
    }
  }
  // lamps: fixture + glow (a dead one, power 0, only a dark tube: the Pesadelo)
  for (const L of map.lamps) {
    const dead = L.power <= 0 ? 0.04 : 1;
    if (L.y > 4 && L.level === 0) { B.dark.box(L.x, 2.1, L.z, 0.12, 4.2, 0.12); glow.push({ x: L.x, y: L.y, z: L.z, sx: 0.4, sy: 0.18, sz: 0.4, color: new THREE.Color(L.color[0], L.color[1], L.color[2]).multiplyScalar(dead) }); }
    else glow.push({ x: L.x, y: L.level * H + CEIL - 0.04, z: L.z, sx: 1.1, sy: 0.06, sz: 0.22, color: new THREE.Color(L.color[0], L.color[1], L.color[2]).multiplyScalar((0.6 + L.power * 0.6) * dead) });
  }
  // exit door + sign, on the face of the wall cell (cx, cz) seen from the floor cell (x, z)
  if (opts.exit !== false) {
    for (const e of map.exit2 ? [map.exit, map.exit2] : [map.exit]) {
      const dx = Math.sign(e.cx + 0.5 - e.x), dz = Math.sign(e.cz + 0.5 - e.z), fx = e.x + dx * 0.5, fz = e.z + dz * 0.5, rot = dx ? Math.PI / 2 : 0;
      B.dark.box(fx + dx * 0.02, 1.15, fz + dz * 0.02, 1.8, 2.3, 0.12, rot);
      B.metal.box(fx - dx * 0.03, 1.15, fz - dz * 0.03, 1.5, 2.1, 0.06, rot);
      glow.push({ x: fx - dx * 0.05, y: 2.6, z: fz - dz * 0.05, sx: dx ? 0.04 : 0.7, sy: 0.2, sz: dx ? 0.7 : 0.04, color: new THREE.Color(0.1, 0.9, 0.3) });
    }
  }
  if (yardId >= 0) yardDetails(map, B, yardId);
  // wear decals: the hand-placed ones and the ones the map spreads by itself
  if (opts.decals !== false) for (const d of allDecals(map)) addDecal(d, dB(d.id));
  const group = new THREE.Group(); const geoms: THREE.BufferGeometry[] = [];
  for (const n of names) if (!B[n].empty) { const g = B[n].build(); geoms.push(g); const m = new THREE.Mesh(g, mats[n]); m.renderOrder = n === 'glass' ? 2 : 0; group.add(m); }
  for (const [key, { b, map: t, tint }] of surf) {
    if (b.empty) continue;
    mats[key] ??= bakedMat({ map: tex[t], color: tint });
    const g = b.build(); geoms.push(g); group.add(new THREE.Mesh(g, mats[key]));
  }
  for (const [id, b] of decalB) {
    if (b.empty) continue;
    const key = `decal:${id}`;
    mats[key] ??= bakedMat({ map: tex[decalKey(id)], transparent: true, alphaTest: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const g = b.build(); geoms.push(g); const m = new THREE.Mesh(g, mats[key]); m.renderOrder = 1; group.add(m);
  }
  const glowGeo = new THREE.BoxGeometry(1, 1, 1); geoms.push(glowGeo);
  for (const gl of glow) { const m = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: gl.color })); m.position.set(gl.x, gl.y, gl.z); m.scale.set(gl.sx, gl.sy, gl.sz); group.add(m); }
  return { group, light, mats, dispose() { geoms.forEach((g) => g.dispose()); Object.values(mats).forEach((m) => m.dispose()); } };
}
export const _unused: V3 | null = null;

const PX = 32;
const UV: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** One decal as a quad just off its floor, ceiling or wall: 32 px = 1 m, centred on the cells it covers. */
function addDecal(d: DecalDef, b: GeoBuilder) {
  const t = decalById(d.id);
  if (!t) return;
  const ww = (t.w * d.scale) / PX, hh = (t.h * d.scale) / PX, base = d.level * H;
  const flip = (uv: [number, number]): [number, number] => (d.flip ? [1 - uv[0], uv[1]] : uv);
  if (d.face === 'chao' || d.face === 'teto') {
    const wc = Math.max(1, Math.ceil(ww - 0.01)), hc = Math.max(1, Math.ceil(hh - 0.01));
    const [cw, ch] = d.rot % 2 ? [hc, wc] : [wc, hc], [sx, sz] = d.rot % 2 ? [hh, ww] : [ww, hh];
    const mx = d.x + cw / 2, mz = d.z + ch / 2, x0 = mx - sx / 2, x1 = mx + sx / 2, z0 = mz - sz / 2, z1 = mz + sz / 2;
    const uv = [0, 1, 2, 3].map((k) => flip(UV[(k + d.rot) % 4]));
    if (d.face === 'chao') { const y = base + 0.012; b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], uv); }
    else { const y = base + CEIL - 0.012; b.quad([x0, y, z1], [x0, y, z0], [x1, y, z0], [x1, y, z1], [uv[0], uv[3], uv[2], uv[1]]); }
    return;
  }
  const run = Math.max(1, Math.ceil(ww - 0.01)), yc = base + decalHeight(t.where, t.h, d.scale), y0 = yc - hh / 2, y1 = yc + hh / 2, e = 0.006;
  // the plane of the wall (just in front of it) and the way the face runs, left to right as seen from the floor
  const P = {
    n: { a: [d.x + run / 2 - ww / 2, d.z + e], b: [d.x + run / 2 + ww / 2, d.z + e] },
    s: { a: [d.x + run / 2 + ww / 2, d.z + 1 - e], b: [d.x + run / 2 - ww / 2, d.z + 1 - e] },
    l: { a: [d.x + 1 - e, d.z + run / 2 - ww / 2], b: [d.x + 1 - e, d.z + run / 2 + ww / 2] },
    o: { a: [d.x + e, d.z + run / 2 + ww / 2], b: [d.x + e, d.z + run / 2 - ww / 2] },
  }[d.face];
  const [ax, az] = P.a, [bx, bz] = P.b;
  b.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], UV.map(flip));
}

/** Concrete paths from every yard door to the others, dark windows on the upper walls, drainpipes in the corners. */
function yardDetails(map: GameMap, B: Record<string, GeoBuilder>, yardId: number) {
  const inYard = (x: number, z: number) => x >= 0 && z >= 0 && x < W && z < W && map.zoneOf[0][idx(x, z)] === yardId && map.cells[0][idx(x, z)] !== SOLID;
  const zone = map.zones[yardId], path = new Set<number>();
  // north/south doors first (they cross the whole yard), then the side doors walk in until they meet a path
  const doors = [...zone.doors].sort((a, b) => Math.abs(b.cz - b.oz) - Math.abs(a.cz - a.oz));
  for (const d of doors) {
    const dx = Math.sign(d.cx - d.ox), dz = Math.sign(d.cz - d.oz);
    let x = d.cx + dx, z = d.cz + dz;
    while (inYard(x, z) && map.block[0][idx(x, z)] === B_NONE && !(path.has(idx(x, z)) && (dx ? true : false))) { path.add(idx(x, z)); x += dx; z += dz; }
  }
  for (const i of path) {
    const cx = i % W, cz = Math.floor(i / W), y = 0.008;
    B.concrete.quad([cx, y, cz + 1], [cx + 1, y, cz + 1], [cx + 1, y, cz], [cx, y, cz], [[cx / 2, cz / 2 + 0.5], [cx / 2 + 0.5, cz / 2 + 0.5], [cx / 2 + 0.5, cz / 2], [cx / 2, cz / 2]]);
  }
  for (let cz = zone.z0; cz <= zone.z1; cz++) for (let cx = zone.x0; cx <= zone.x1; cx++) {
    if (!inYard(cx, cz)) continue;
    const walls = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).filter(([dx, dz]) => !isOpen(map, 0, cx + dx, cz + dz) && map.cells[0][idx(cx + dx, cz + dz)] === SOLID);
    for (const [dx, dz] of walls) {
      const along = dx ? cz : cx;
      if (along % 3 !== 1) continue;
      // a dark upper-floor window on the wall face
      const fx = cx + 0.5 + dx * 0.5 - dx * 0.03, fz = cz + 0.5 + dz * 0.5 - dz * 0.03, rot = dx ? Math.PI / 2 : 0, y = H + 1.55;
      B.dark.box(fx, y, fz, 0.86, 1.3, 0.03, rot);
      B.wood.box(fx, y + 0.68, fz, 0.98, 0.07, 0.06, rot); B.wood.box(fx, y - 0.68, fz, 0.98, 0.07, 0.06, rot);
      B.wood.box(fx, y, fz, 0.98, 0.04, 0.05, rot);
      for (const s of [-0.47, 0, 0.47]) B.wood.box(fx + (dx ? 0 : s), y, fz + (dx ? s : 0), 0.05, 1.42, 0.05, rot);
      B.concrete.box(fx - dx * 0.05, y - 0.76, fz - dz * 0.05, dx ? 0.16 : 1.04, 0.06, dx ? 1.04 : 0.16);
    }
    // inner corner of the yard walls: a drainpipe from the roof to the ground
    for (const [ax, az] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (walls.some(([dx]) => dx === ax) && walls.some(([, dz]) => dz === az)) {
        const px = cx + 0.5 + ax * 0.42, pz = cz + 0.5 + az * 0.42;
        B.metal.box(px, H, pz, 0.1, 2 * H, 0.1);
        B.metal.box(px - ax * 0.08, 0.06, pz - az * 0.08, 0.2, 0.08, 0.2);
      }
    }
  }
}
