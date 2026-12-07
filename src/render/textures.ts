import * as THREE from 'three';
import { rng } from '../sim/rng';

type Draw = (c: CanvasRenderingContext2D, s: number, R: ReturnType<typeof rng>) => void;
function tex(size: number, seed: number, draw: Draw, repeat = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d')!; draw(c, size, rng(seed));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * The game's textures. Surfaces, materials and wear decals are pixel-art PNGs (src/assets/textures, see textureSet.ts),
 * loaded once at start-up by loadTextures() and shown sharp: no smoothing up close, mipmaps far away.
 * Smoke, fog, glass and the blood of the effects stay drawn in code: they are effects, not surfaces.
 */
export const TEXTURE_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/textures/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]),
);
const images = new Map<string, HTMLImageElement>();
let loading: Promise<void> | null = null;

/** Loads every PNG once; makeTextures() needs this to have finished. */
export function loadTextures(): Promise<void> {
  loading ??= Promise.all(Object.entries(TEXTURE_URLS).map(([key, url]) => new Promise<void>((ok, fail) => {
    const img = new Image();
    img.onload = () => { images.set(key, img); ok(); };
    img.onerror = () => fail(new Error(`textura não carregou: ${key}`));
    img.src = url;
  }))).then(() => undefined);
  return loading;
}

/** Sharp pixels up close, mipmaps far away (no shimmer); surfaces repeat, decals do not. */
export function texConfig<T extends THREE.Texture>(t: T, repeat = true): T {
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * Every texture by key: the PNG keys ('tijolo_a', 'madeira', 'decal_racha_p'…), the old names the rest of the code uses
 * (wall, floor, ceil, yard, concrete, wood, metal, cloth) and the effect textures (smoke, fog, glass, blood).
 */
export type Textures = Record<string, THREE.Texture>;
const ALIASES: Record<string, string> = { wall: 'reboco_a', floor: 'ladrilho_a', ceil: 'forro_a', yard: 'terra_a', concrete: 'concreto_a', wood: 'madeira', metal: 'metal', cloth: 'tecido' };

export function makeTextures(): Textures {
  if (!images.size) throw new Error('texturas ainda não carregadas: chame loadTextures() antes');
  const t: Textures = {};
  for (const [key, img] of images) { const x = texConfig(new THREE.Texture(img), !key.startsWith('decal_')); x.needsUpdate = true; t[key] = x; }
  for (const [alias, key] of Object.entries(ALIASES)) t[alias] = t[key];
  return { ...t, ...effects() };
}

function effects() {
  const smoke = tex(128, 9, (c, s, R) => {
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) { const x = s / 2 + R.range(-22, 22), y = s / 2 + R.range(-22, 22), r = R.range(14, 40), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); }
  }, false);
  const fog = tex(128, 10, (c, s, R) => {
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 18; i++) { const x = s / 2 + R.range(-26, 26), y = s / 2 + R.range(-18, 18), r = R.range(18, 38), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); }
  }, false);
  const glass = tex(256, 11, (c, s, R) => {
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 150; i++) {
      const x = R.range(8, s - 8), y = R.range(8, s - 8), r = R.range(2, 9), a = R.range(0, 6.28);
      c.fillStyle = `rgba(${190 + R.int(60)},${210 + R.int(40)},${220 + R.int(30)},${R.range(0.55, 0.95)})`;
      c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a + 2.2) * r * R.range(0.4, 1), y + Math.sin(a + 2.2) * r); c.lineTo(x + Math.cos(a + 4.1) * r * R.range(0.3, 1), y + Math.sin(a + 4.1) * r); c.fill();
    }
  }, false);
  const blood = tex(256, 12, (c, s, R) => {
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) { const x = s / 2 + R.range(-70, 70), y = s / 2 + R.range(-70, 70), r = R.range(8, 46), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(60,6,4,0.85)'); g.addColorStop(0.7, 'rgba(45,4,3,0.6)'); g.addColorStop(1, 'rgba(40,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); }
  }, false);
  return { smoke, fog, glass, blood };
}
