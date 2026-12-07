/**
 * Writes the texture PNGs that are missing in src/assets/textures. The PNGs are the originals: an existing file is never
 * overwritten, unless it is named with --force (e.g. `npm run texturas -- --force tijolo_b decal_papel`).
 */
import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { SURFACES, MATERIALS, DECALS, VARIANTS, surfaceKey, decalKey } from '../src/render/textureSet';
import { drawSurface, drawMaterial } from '../src/texgen/surfaces';
import { drawDecal } from '../src/texgen/decals';
import { encodePng } from '../src/texgen/png';
import type { Pixels } from '../src/texgen/pixels';

const dir = 'src/assets/textures';
const args = process.argv.slice(2), i = args.indexOf('--force'), force = new Set(i >= 0 ? args.slice(i + 1) : []);
const all: [string, () => Pixels][] = [
  ...SURFACES.flatMap((s) => VARIANTS.map((v) => [surfaceKey(s.id, v), () => drawSurface(s.id, v)] as [string, () => Pixels])),
  ...MATERIALS.map((m) => [m.id, () => drawMaterial(m.id)] as [string, () => Pixels]),
  ...DECALS.map((d) => [decalKey(d.id), () => drawDecal(d.id)] as [string, () => Pixels]),
];
mkdirSync(dir, { recursive: true });
let made = 0, kept = 0;
for (const [key, draw] of all) {
  const file = `${dir}/${key}.png`;
  if (existsSync(file) && !force.has(key)) { kept++; continue; }
  writeFileSync(file, encodePng(draw(), (b) => new Uint8Array(deflateSync(b))));
  made++;
}
console.log(`criado: ${made}, mantido: ${kept}`);
