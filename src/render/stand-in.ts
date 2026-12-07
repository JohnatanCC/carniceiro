import * as THREE from 'three';

/** stand-in dreamer height, feet to the top of the head */
export const STAND_IN_H = 1.7;
const R = 0.28;
/** muted school-uniform colours, one per place in the row */
export const STAND_IN_COLORS = [0x6f7f8c, 0x8c6f5a, 0x5f7a62, 0x7c6a88];

/** A low-poly capsule, feet at y = 0: the dreamer until it gets its own model. */
export function standInGeometry(): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(R, STAND_IN_H - 2 * R, 3, 8);
  g.translate(0, STAND_IN_H / 2, 0);
  return g;
}
export const standInColor = (place: number) => STAND_IN_COLORS[((place % STAND_IN_COLORS.length) + STAND_IN_COLORS.length) % STAND_IN_COLORS.length];

/** A name tag that always faces the camera: the name, and a check mark when ready. */
export function nameSprite(text: string, ready: boolean): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '28px "Times New Roman", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = ready ? `${text}  ✔` : text;
  g.fillStyle = 'rgba(0,0,0,0.55)'; const w = Math.min(250, g.measureText(label).width + 24); g.fillRect(128 - w / 2, 12, w, 40);
  g.fillStyle = '#000'; g.fillText(label, 130, 34);
  g.fillStyle = ready ? '#cfe6b8' : '#e6dccb'; g.fillText(label, 128, 32);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.2, 0.3, 1); s.renderOrder = 10;
  return s;
}
