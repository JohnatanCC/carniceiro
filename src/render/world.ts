import * as THREE from 'three';
import { GameMap, H, W, CEIL, idx, isOpen, rampHeight } from '../sim/map';
import { rng } from '../sim/rng';
import { GeoBuilder, bakedMat, makeLight, LightFn, V3 } from './builder';
import { Textures } from './textures';

export interface World { group: THREE.Group; light: LightFn; mats: Record<string, THREE.Material>; dispose(): void }

export function buildWorld(map: GameMap, tex: Textures): World {
  const light = makeLight(map);
  const names = ['wall', 'floor', 'ceil', 'yard', 'wood', 'metal', 'cabinet', 'concrete', 'cloth', 'dark', 'glass', 'blood'] as const;
  const B = Object.fromEntries(names.map((n) => [n, new GeoBuilder(light)])) as Record<(typeof names)[number], GeoBuilder>;
  const glow: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: THREE.Color }[] = [];
  const mats: Record<string, THREE.Material> = {
    wall: bakedMat({ map: tex.wall }), floor: bakedMat({ map: tex.floor }), ceil: bakedMat({ map: tex.ceil }), yard: bakedMat({ map: tex.yard }),
    wood: bakedMat({ map: tex.wood }), metal: bakedMat({ map: tex.metal }), cabinet: bakedMat({ map: tex.metal, color: 0xb9b4a2 }),
    concrete: bakedMat({ map: tex.concrete }), cloth: bakedMat({ map: tex.cloth }), dark: bakedMat({ map: tex.wood, color: 0x2a2623 }),
    glass: bakedMat({ map: tex.glass, transparent: true, alphaTest: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }),
    blood: bakedMat({ map: tex.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  };
  const yardId = map.zones.find((z) => z.kind === 'yard')!.id;
  const wallQuad = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, b = B.wall) => {
    const u0 = (x0 + z0) / 2, u1 = (x1 + z1) / 2 + (x1 === x0 && z1 === z0 ? 0 : 0), v0 = 0, v1 = (y1 - y0) / H;
    const uu1 = u0 + Math.hypot(x1 - x0, z1 - z0) / 2;
    void u1;
    b.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [[u0, v0], [uu1, v0], [uu1, v1], [u0, v1]]);
  };
  for (let level = 0; level < 2; level++) {
    const y0 = level * H;
    for (let cz = 0; cz < W; cz++) for (let cx = 0; cx < W; cx++) {
      if (!isOpen(map, level, cx, cz)) continue;
      const i = idx(cx, cz), ramp = map.ramp[i], yardCell = level === 0 && map.zoneOf[0][i] === yardId;
      if (!ramp) {
        (yardCell ? B.yard : B.floor).quad([cx, y0, cz + 1], [cx + 1, y0, cz + 1], [cx + 1, y0, cz], [cx, y0, cz], [[cx / 2, -(cz + 1) / 2], [(cx + 1) / 2, -(cz + 1) / 2], [(cx + 1) / 2, -cz / 2], [cx / 2, -cz / 2]]);
      }
      if (!yardCell && !(ramp && level === 0)) {
        const y = y0 + CEIL;
        B.ceil.quad([cx, y, cz], [cx + 1, y, cz], [cx + 1, y, cz + 1], [cx, y, cz + 1], [[cx, cz], [cx + 1, cz], [cx + 1, cz + 1], [cx, cz + 1]]);
      }
      const top = yardCell ? 2 * H : y0 + H;
      if (!isOpen(map, level, cx - 1, cz)) wallQuad(cx, cz + 1, cx, cz, y0, top);
      if (!isOpen(map, level, cx + 1, cz)) wallQuad(cx + 1, cz, cx + 1, cz + 1, y0, top);
      if (!isOpen(map, level, cx, cz - 1)) wallQuad(cx, cz, cx + 1, cz, y0, top);
      if (!isOpen(map, level, cx, cz + 1)) wallQuad(cx + 1, cz + 1, cx, cz + 1, y0, top);
      if (map.glass[level][i] && !ramp) B.glass.quad([cx, y0 + 0.02, cz + 1], [cx + 1, y0 + 0.02, cz + 1], [cx + 1, y0 + 0.02, cz], [cx, y0 + 0.02, cz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    // door lintels
    for (const { cx, cz } of map.doorways.filter((d) => d.level === level)) B.wall.box(cx + 0.5, y0 + (2.3 + H) / 2, cz + 0.5, 1, H - 2.3, 1, 0, 0.5);
    for (const w of map.windows) if (w.level === level) {
      B.wall.box(w.cx + 0.5, y0 + 0.475, w.cz + 0.5, 1, 0.95, 1, 0, 0.5);
      B.wall.box(w.cx + 0.5, y0 + (2.15 + H) / 2, w.cz + 0.5, 1, H - 2.15, 1, 0, 0.5);
      B.wood.box(w.cx + 0.5, y0 + 0.98, w.cz + 0.5, w.passX ? 1.04 : 1, 0.06, w.passX ? 1 : 1.04);
    }
  }
  // stairs
  for (const r of map.ramps) {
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
    // railing on the upper floor (the top cell of the ramp stays open)
    const [ra, rb] = r.rise === -1 ? [r.x0 + 1.2, r.x1 + 1] : [r.x0, r.x1 - 0.2];
    B.dark.box((ra + rb) / 2, H + 0.5, edgeZ, rb - ra, 1.0, 0.08);
  }
  // furniture and containers
  const R = rng(4242);
  for (const p of map.props) {
    const x = p.cx + 0.5, z = p.cz + 0.5, y = p.level * H;
    switch (p.kind) {
      case 'desk': B.wood.box(x, y + 0.72, z, 0.72, 0.05, 0.5, R.range(-0.25, 0.25)); B.dark.box(x, y + 0.36, z, 0.6, 0.7, 0.04, R.range(-0.2, 0.2)); B.dark.box(x, y + 0.24, z + 0.42, 0.36, 0.46, 0.36, R.range(-0.5, 0.5)); break;
      case 'table': B.wood.box(x, y + 0.78, z, 1.0, 0.07, 0.96); B.dark.box(x, y + 0.38, z, 0.9, 0.76, 0.06); break;
      case 'shelf': B.wood.box(x, y + 1.05, z, 0.5, 2.1, 1.0); for (const h of [0.5, 1.0, 1.5]) B.cloth.box(x, y + h + 0.12, z, 0.56, 0.22, 0.9); break;
      case 'bed': B.metal.box(x, y + 0.3, z, 0.95, 0.08, 0.98); B.cloth.box(x, y + 0.45, z, 0.9, 0.22, 0.95); break;
      case 'piano': B.dark.box(x, y + 0.6, z, 1.0, 1.2, 0.75); B.cloth.box(x, y + 0.78, z + 0.42, 0.96, 0.05, 0.16); break;
      case 'bench': B.wood.box(x, y + 0.42, z, 1.0, 0.07, 0.42); B.dark.box(x, y + 0.2, z, 0.9, 0.4, 0.06); break;
      case 'pillar': B.concrete.box(x, y + CEIL / 2, z, 0.9, CEIL, 0.9); B.dark.box(x, y + 0.08, z, 1.0, 0.16, 1.0); break;
      case 'rubble':
        for (let k = 0; k < 5; k++) { const s = R.range(0.3, 0.75); B.concrete.box(x + R.range(-0.3, 0.3), y + s * 0.4 + R.range(0, 0.9), z + R.range(-0.3, 0.3), s, s * R.range(0.5, 1.1), s * R.range(0.6, 1.2), R.range(0, 3)); }
        B.concrete.box(x, y + 1.5, z, 1.02, 3.0 + R.range(0, 0.4), 1.02, 0, 0.7);
        if (R.next() < 0.5) B.wood.box(x + R.range(-0.2, 0.2), y + R.range(1.2, 2.6), z + R.range(-0.2, 0.2), 1.6, 0.12, 0.2, R.range(0, 3));
        break;
    }
  }
  for (const c of map.containers) {
    const x = c.cx + 0.5, z = c.cz + 0.5, y = c.level * H;
    if (c.kind === 'gaveta') { B.wood.box(x, y + 0.42, z, 0.9, 0.84, 0.9); B.dark.box(x, y + 0.86, z, 0.96, 0.05, 0.96); }
    else B.cabinet.box(x, y + 0.9, z, 0.9, 1.8, 0.9);
  }
  // lamps: fixture + glow
  for (const L of map.lamps) {
    if (L.y > 4 && L.level === 0) { B.dark.box(L.x, 2.1, L.z, 0.12, 4.2, 0.12); glow.push({ x: L.x, y: L.y, z: L.z, sx: 0.4, sy: 0.18, sz: 0.4, color: new THREE.Color(L.color[0], L.color[1], L.color[2]) }); }
    else glow.push({ x: L.x, y: L.level * H + CEIL - 0.04, z: L.z, sx: 1.1, sy: 0.06, sz: 0.22, color: new THREE.Color(L.color[0], L.color[1], L.color[2]).multiplyScalar(0.6 + L.power * 0.6) });
  }
  // exit door + sign
  B.dark.box(map.exit.x, 1.15, map.exit.cz + 0.02, 1.8, 2.3, 0.12);
  B.metal.box(map.exit.x, 1.15, map.exit.cz - 0.03, 1.5, 2.1, 0.06);
  glow.push({ x: map.exit.x, y: 2.6, z: map.exit.cz - 0.05, sx: 0.7, sy: 0.2, sz: 0.04, color: new THREE.Color(0.1, 0.9, 0.3) });
  // yard: dead trees
  for (const [tx, tz] of [[17, 27], [28, 16], [26, 29]]) {
    B.dark.box(tx, 2.0, tz, 0.3, 4.0, 0.3, 0.4);
    for (let k = 0; k < 4; k++) B.dark.box(tx + R.range(-0.6, 0.6), R.range(2.4, 4.2), tz + R.range(-0.6, 0.6), 1.5, 0.1, 0.1, R.range(0, 3));
  }
  // blood stains
  const all = map.zones.filter((z) => z.kind !== 'stairs').flatMap((z) => z.free.map((c) => ({ c, level: z.level })));
  for (let k = 0; k < 26; k++) {
    const { c, level } = R.pick(all), cx = c % W, cz = Math.floor(c / W), s = R.range(0.7, 1.6), x = cx + 0.5, z = cz + 0.5, y = level * H + 0.012;
    B.blood.quad([x - s, y, z + s], [x + s, y, z + s], [x + s, y, z - s], [x - s, y, z - s], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  const group = new THREE.Group(); const geoms: THREE.BufferGeometry[] = [];
  for (const n of names) if (!B[n].empty) { const g = B[n].build(); geoms.push(g); const m = new THREE.Mesh(g, mats[n]); m.renderOrder = n === 'blood' ? 1 : n === 'glass' ? 2 : 0; group.add(m); }
  const glowGeo = new THREE.BoxGeometry(1, 1, 1); geoms.push(glowGeo);
  for (const gl of glow) { const m = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: gl.color })); m.position.set(gl.x, gl.y, gl.z); m.scale.set(gl.sx, gl.sy, gl.sz); group.add(m); }
  return { group, light, mats, dispose() { geoms.forEach((g) => g.dispose()); Object.values(mats).forEach((m) => m.dispose()); } };
}
export const _unused: V3 | null = null;
