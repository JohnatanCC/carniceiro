import * as THREE from 'three';

/** Morph target names, in the order they sit in `morphAttributes.position`. */
export const MORPHS = ['jawOpen', 'scream', 'eyesWide', 'sneer', 'stretch'] as const;
export type MorphName = (typeof MORPHS)[number];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Smoothstep that also works with e0 > e1 (falling edge). */
const ss = (e0: number, e1: number, x: number) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
const blob = (dx: number, dy: number, rx: number, ry: number) => clamp01(1 - Math.hypot(dx / rx, dy / ry));

const EYE_Y = 0.035, EYE_X = 0.045, MOUTH_Y = -0.095;

/** A pale, distorted human head facing +z (≈0.13 × 0.2 × 0.14 m), sculpted per seed, with expression morphs. */
export function makeFaceGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 48, 36), pos = g.attributes.position, n = pos.count;
  const r = (k: number) => hash(seed, k, seed * 0.37, 1);
  const lean = (r(1) - 0.5) * 0.3, browBulge = 0.01 + r(2) * 0.02, eyeSkew = (r(3) - 0.5) * 0.02, mouthX = (r(4) - 0.5) * 0.02;
  const colors = new Float32Array(n * 3);
  const morphs = MORPHS.map(() => new Float32Array(n * 3));

  for (let i = 0; i < n; i++) {
    let x = pos.getX(i) * 0.13, y = pos.getY(i) * 0.2, z = pos.getZ(i) * 0.14;
    const front = ss(0.03, 0.1, z);
    // asymmetric skull: leaning crown, uneven brow, narrow jaw
    x += lean * y * 0.4;
    if (y > 0.04) z += browBulge * front * (x > 0 ? 1 : 0.4);
    if (y < -0.08) x *= 0.82;
    z *= 1 - 0.12 * front;
    // sockets, nose and mouth
    const ex = x > 0 ? EYE_X : -EYE_X, ey = EYE_Y + (x > 0 ? eyeSkew : -eyeSkew);
    const eye = blob(x - ex, y - ey, 0.04, 0.034) * front;
    const nose = blob(x, y + 0.01, 0.015, 0.035) * front;
    const mouth = blob(x - mouthX, y - MOUTH_Y, 0.05, 0.022) * front;
    z += -0.028 * eye + 0.018 * nose - 0.02 * mouth;
    pos.setXYZ(i, x, y, z);

    // pale skin with blotches; sockets and mouth almost black
    const spot = hash(Math.round(x * 60), Math.round(y * 60), Math.round(z * 60), seed);
    const pale = 0.58 + 0.16 * spot, bruise = spot > 0.8 ? 0.6 : 1;
    // sockets, mouth and the back of the skull sink into the dark mass: only the face reads
    const dark = Math.max(Math.max(eye, mouth) ** 0.6, ss(0.04, -0.05, z));
    colors[i * 3] = (pale * bruise) * (1 - dark) + 0.02 * dark;
    colors[i * 3 + 1] = (pale * 0.9 * bruise * bruise) * (1 - dark) + 0.01 * dark;
    colors[i * 3 + 2] = (pale * 0.8 * bruise * bruise) * (1 - dark) + 0.01 * dark;

    const set = (k: number, dx: number, dy: number, dz: number) => { morphs[k][i * 3] = dx; morphs[k][i * 3 + 1] = dy; morphs[k][i * 3 + 2] = dz; };
    // jawOpen: everything under the mouth drops and swings back
    const jaw = ss(-0.07, -0.12, y);
    set(0, 0, -0.07 * jaw, -0.02 * jaw);
    // scream: mouth torn far past natural, the right side lower; cheeks sink
    const low = ss(-0.05, -0.11, y), side = x > 0 ? 1.5 : 0.6, cheek = ss(0.04, 0.07, Math.abs(x)) * ss(0.0, -0.06, y) * front;
    set(1, -Math.sign(x) * 0.012 * cheek, -0.12 * low * side, -0.015 * low - 0.012 * cheek);
    // eyesWide: sockets grow
    set(2, (x - ex) * 0.5 * eye, (y - ey) * 0.5 * eye, -0.012 * eye);
    // sneer: one mouth corner and the nostril pull up
    const corner = blob(x - 0.035, y - MOUTH_Y, 0.03, 0.03) * front + nose * 0.5 * (x > 0 ? 1 : 0);
    set(3, 0.004 * corner, 0.022 * corner, 0.004 * corner);
    // stretch: lower half melts down and outward
    const melt = ss(0.0, -0.2, y);
    set(4, x * 0.18 * melt, -0.06 * melt, 0.01 * melt);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.morphAttributes.position = morphs.map((m) => new THREE.BufferAttribute(m, 3));
  g.morphTargetsRelative = true;
  g.computeVertexNormals();
  return g;
}

/** Shared material for every face; faint self-glow so they read in the dark. */
export function makeFaceMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, emissive: 0x1a120c, emissiveIntensity: 0.45 });
}
