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
function speckle(c: CanvasRenderingContext2D, s: number, R: ReturnType<typeof rng>, n: number, dark: number, light: number, max = 3) {
  for (let i = 0; i < n; i++) {
    const d = R.next() < 0.6; c.fillStyle = d ? `rgba(0,0,0,${R.range(0.02, dark)})` : `rgba(255,255,255,${R.range(0.01, light)})`;
    const w = R.range(1, max); c.fillRect(R.range(0, s), R.range(0, s), w, w * R.range(0.6, 1.6));
  }
}
function stains(c: CanvasRenderingContext2D, s: number, R: ReturnType<typeof rng>, n: number, color: string, rmin: number, rmax: number) {
  for (let i = 0; i < n; i++) {
    const x = R.range(0, s), y = R.range(0, s), r = R.range(rmin, rmax), g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g;
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) { c.save(); c.translate(ox, oy); c.fillRect(x - r, y - r, 2 * r, 2 * r); c.restore(); }
  }
}
export interface Textures { wall: THREE.Texture; floor: THREE.Texture; ceil: THREE.Texture; yard: THREE.Texture; wood: THREE.Texture; metal: THREE.Texture; concrete: THREE.Texture; cloth: THREE.Texture; smoke: THREE.Texture; fog: THREE.Texture; glass: THREE.Texture; blood: THREE.Texture }

export function makeTextures(): Textures {
  const wall = tex(512, 1, (c, s, R) => {
    c.fillStyle = '#8d8873'; c.fillRect(0, 0, s, s);
    const split = s * 0.62; // v grows upward: canvas bottom = floor
    c.fillStyle = '#4c5647'; c.fillRect(0, split, s, s - split);
    c.fillStyle = '#2f2a22'; c.fillRect(0, split - 6, s, 10); c.fillRect(0, s - 22, s, 22);
    stains(c, s, R, 26, 'rgba(40,32,20,0.22)', 30, 120); stains(c, s, R, 10, 'rgba(15,12,8,0.35)', 20, 70);
    for (let i = 0; i < 40; i++) { const x = R.range(0, s), y = R.range(0, s * 0.6), h = R.range(30, 220); const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(25,20,12,0.28)'); g.addColorStop(1, 'rgba(25,20,12,0)'); c.fillStyle = g; c.fillRect(x, y, R.range(1.5, 5), h); }
    for (let i = 0; i < 14; i++) { c.strokeStyle = `rgba(20,18,14,${R.range(0.15, 0.4)})`; c.lineWidth = 1; c.beginPath(); let x = R.range(0, s), y = R.range(0, s); c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += R.range(-18, 18); y += R.range(8, 30); c.lineTo(x, y); } c.stroke(); }
    speckle(c, s, R, 9000, 0.16, 0.05);
  });
  const floor = tex(512, 2, (c, s, R) => {
    const t = s / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#7d6f58' : '#6a5a48'; c.fillRect(i * t, j * t, t, t);
      c.fillStyle = 'rgba(30,22,16,0.75)'; c.fillRect(i * t + t / 2 - 22, j * t + t / 2 - 22, 44, 44);
      c.strokeStyle = 'rgba(20,15,10,0.7)'; c.lineWidth = 3; c.strokeRect(i * t + 1.5, j * t + 1.5, t - 3, t - 3);
    }
    stains(c, s, R, 30, 'rgba(20,14,8,0.3)', 25, 110); stains(c, s, R, 8, 'rgba(60,20,10,0.16)', 30, 90);
    speckle(c, s, R, 12000, 0.2, 0.05);
  });
  const ceil = tex(256, 3, (c, s, R) => {
    c.fillStyle = '#6f6c62'; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(25,22,18,0.8)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, s - 3, s - 3);
    stains(c, s, R, 12, 'rgba(45,35,18,0.3)', 20, 70); speckle(c, s, R, 4000, 0.2, 0.04);
  });
  const yard = tex(512, 4, (c, s, R) => {
    c.fillStyle = '#4a4b45'; c.fillRect(0, 0, s, s); stains(c, s, R, 40, 'rgba(34,44,26,0.5)', 30, 110); stains(c, s, R, 20, 'rgba(15,15,14,0.4)', 20, 80);
    c.strokeStyle = 'rgba(15,15,13,0.7)'; c.lineWidth = 2; c.strokeRect(1, 1, s - 2, s - 2);
    for (let i = 0; i < 900; i++) { c.strokeStyle = `rgba(${40 + R.int(30)},${60 + R.int(40)},${30 + R.int(20)},0.5)`; const x = R.range(0, s), y = R.range(0, s); c.beginPath(); c.moveTo(x, y); c.lineTo(x + R.range(-3, 3), y - R.range(3, 9)); c.stroke(); }
    speckle(c, s, R, 9000, 0.25, 0.06);
  });
  const wood = tex(256, 5, (c, s, R) => {
    c.fillStyle = '#5b3f29'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 180; i++) { c.fillStyle = `rgba(${R.next() < 0.5 ? '20,12,6' : '120,85,50'},${R.range(0.05, 0.22)})`; c.fillRect(0, R.range(0, s), s, R.range(1, 4)); }
    c.fillStyle = 'rgba(15,9,5,0.7)'; for (let y = 0; y < s; y += s / 4) c.fillRect(0, y, s, 3);
    stains(c, s, R, 10, 'rgba(15,10,6,0.35)', 15, 60); speckle(c, s, R, 3000, 0.2, 0.04);
  });
  const metal = tex(256, 6, (c, s, R) => {
    c.fillStyle = '#566158'; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(15,18,16,0.85)'; c.lineWidth = 4; c.strokeRect(8, 8, s - 16, s - 16);
    c.fillStyle = 'rgba(12,14,12,0.85)'; for (let i = 0; i < 6; i++) c.fillRect(s * 0.25, s * 0.12 + i * 9, s * 0.5, 4);
    c.fillStyle = 'rgba(20,20,18,0.9)'; c.fillRect(s * 0.78, s * 0.5, 10, 26);
    stains(c, s, R, 22, 'rgba(95,48,20,0.4)', 8, 40); stains(c, s, R, 8, 'rgba(10,10,10,0.4)', 15, 60);
    speckle(c, s, R, 5000, 0.25, 0.08);
  });
  const concrete = tex(256, 7, (c, s, R) => { c.fillStyle = '#5e5b55'; c.fillRect(0, 0, s, s); stains(c, s, R, 20, 'rgba(20,18,16,0.35)', 15, 70); speckle(c, s, R, 9000, 0.3, 0.1, 4); });
  const cloth = tex(128, 8, (c, s, R) => { c.fillStyle = '#8a8674'; c.fillRect(0, 0, s, s); stains(c, s, R, 10, 'rgba(70,30,20,0.35)', 10, 40); speckle(c, s, R, 2500, 0.2, 0.06); });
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
  return { wall, floor, ceil, yard, wood, metal, concrete, cloth, smoke, fog, glass, blood };
}
