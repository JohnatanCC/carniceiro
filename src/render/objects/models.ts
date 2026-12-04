import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Geometries of the objects that change during play. Origin on the floor; fronts face +z. */

type Piece = [THREE.BufferGeometry, number, number, number, number?, number?, number?];
/** Merge pieces placed at (x, y, z) with optional rotation (rx, ry, rz). */
function merge(pieces: Piece[]): THREE.BufferGeometry {
  const parts = pieces.map(([g, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    g.applyMatrix4(m); return g;
  });
  const out = mergeGeometries(parts)!; parts.forEach((p) => p.dispose());
  return out;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Barricade: uneven vertical planks, two cross bars and nail heads. 0.95 wide, 2.3 tall, pivot at the base. */
export function palletGeo(): THREE.BufferGeometry {
  const widths = [0.17, 0.14, 0.18, 0.13, 0.16, 0.15], gap = 0.004, total = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
  const hs = [2.3, 2.26, 2.29, 2.22, 2.3, 2.25];
  const p: Piece[] = [];
  let x = -total / 2;
  widths.forEach((w, i) => { p.push([box(w, hs[i], 0.025), x + w / 2, hs[i] / 2, 0.03]); x += w + gap; });
  for (const y of [0.45, 1.85]) {
    p.push([box(total, 0.11, 0.04), 0, y, -0.005]);
    let nx = -total / 2;
    for (const w of widths) { p.push([box(0.016, 0.016, 0.012), nx + w / 2, y + 0.025, 0.048]); p.push([box(0.016, 0.016, 0.012), nx + w / 2, y - 0.025, 0.048]); nx += w + gap; }
  }
  p.push([box(total * 0.95, 0.09, 0.035), 0, 1.15, -0.004, 0, 0, 0.5]); // diagonal brace
  const g = merge(p);
  // the brace pokes past the frame: clamp it back inside the 0.95 board width
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, Math.max(-0.475, Math.min(0.475, pos.getX(i))));
  g.computeVertexNormals();
  return g;
}
/** Low prop under the tip of a fallen barricade when nothing else holds it. */
export function crateGeo(): THREE.BufferGeometry {
  return merge([[box(0.35, 1.0, 0.35), 0, 0.5, 0], [box(0.37, 0.06, 0.37), 0, 1.03, 0], [box(0.37, 0.06, 0.37), 0, 0.03, 0]]);
}
export function splinterGeo(): THREE.BufferGeometry { return merge([[box(0.02, 0.15, 0.03), 0, 0.075, 0]]); }
export function plankPieceGeo(): THREE.BufferGeometry { return merge([[box(0.6, 0.04, 0.12), 0, 0.02, 0]]); }

/** Locker shell, open at the front (+z): back, sides, top cap and kick plate. 0.94 × 2.0 × 0.86. */
export function lockerBodyGeo(): THREE.BufferGeometry {
  return merge([
    [box(0.94, 2.0, 0.03), 0, 1.0, -0.415], [box(0.03, 2.0, 0.86), -0.455, 1.0, 0], [box(0.03, 2.0, 0.86), 0.455, 1.0, 0],
    [box(0.94, 0.05, 0.86), 0, 1.975, 0], [box(0.94, 0.08, 0.86), 0, 0.04, 0], [box(0.96, 0.04, 0.88), 0, 2.02, 0],
  ]);
}
/** Locker door, hinge on x = 0: louvre vents top and bottom, handle with hasp, number plate. */
export function lockerDoorGeo(): THREE.BufferGeometry {
  const p: Piece[] = [[box(0.9, 1.9, 0.025), 0.45, 1.0, 0]];
  for (let k = 0; k < 5; k++) { p.push([box(0.5, 0.018, 0.02), 0.45, 1.62 + k * 0.045, 0.014, -0.5]); p.push([box(0.5, 0.018, 0.02), 0.45, 0.2 + k * 0.045, 0.014, -0.5]); }
  p.push([box(0.04, 0.18, 0.04), 0.8, 1.0, 0.03], [box(0.05, 0.05, 0.02), 0.8, 1.13, 0.02], [box(0.16, 0.07, 0.01), 0.45, 1.86, 0.015]);
  return merge(p);
}
export function padlockGeo(): THREE.BufferGeometry {
  return merge([[box(0.08, 0.09, 0.04), 0, 0.045, 0], [new THREE.TorusGeometry(0.03, 0.007, 6, 10, Math.PI), 0, 0.09, 0]]);
}

/** Wooden chest of drawers, open slot on top (the moving drawer); the two lower drawers are fixed. 0.9 × 0.84 × 0.9. */
export function drawerBodyGeo(): THREE.BufferGeometry {
  return merge([
    [box(0.9, 0.84, 0.03), 0, 0.42, -0.435], [box(0.03, 0.84, 0.9), -0.435, 0.42, 0], [box(0.03, 0.84, 0.9), 0.435, 0.42, 0],
    [box(0.96, 0.05, 0.96), 0, 0.865, 0], [box(0.9, 0.04, 0.9), 0, 0.02, 0], [box(0.84, 0.02, 0.86), 0, 0.57, 0],
    [box(0.84, 0.24, 0.03), 0, 0.17, 0.435], [box(0.84, 0.24, 0.03), 0, 0.43, 0.435],
    [box(0.16, 0.03, 0.03), 0, 0.2, 0.46], [box(0.16, 0.03, 0.03), 0, 0.46, 0.46],
  ]);
}
/** The top drawer: front at z = 0, tray going back (−z). */
export function drawerGeo(): THREE.BufferGeometry {
  return merge([
    [box(0.84, 0.24, 0.03), 0, 0.12, 0], [box(0.16, 0.03, 0.03), 0, 0.15, 0.025],
    [box(0.78, 0.02, 0.8), 0, 0.02, -0.41], [box(0.02, 0.16, 0.8), -0.38, 0.1, -0.41], [box(0.02, 0.16, 0.8), 0.38, 0.1, -0.41], [box(0.78, 0.16, 0.02), 0, 0.1, -0.8],
  ]);
}
/** Tall metal cupboard, open front, with shelves. 0.9 × 1.8 × 0.9. */
export function cabinetBodyGeo(): THREE.BufferGeometry {
  const p: Piece[] = [[box(0.9, 1.8, 0.03), 0, 0.9, -0.435], [box(0.03, 1.8, 0.9), -0.435, 0.9, 0], [box(0.03, 1.8, 0.9), 0.435, 0.9, 0], [box(0.9, 0.04, 0.9), 0, 1.78, 0], [box(0.9, 0.06, 0.9), 0, 0.03, 0]];
  for (const y of [0.5, 0.95, 1.4]) p.push([box(0.84, 0.02, 0.84), 0, y, 0]);
  return merge(p);
}
/** One cupboard door leaf, hinge on x = 0. */
export function cabinetDoorGeo(): THREE.BufferGeometry {
  // handle on both faces, so the right leaf can be the left one turned half around
  return merge([[box(0.44, 1.72, 0.025), 0.22, 0.9, 0], [box(0.03, 0.16, 0.03), 0.39, 0.95, 0.025], [box(0.03, 0.16, 0.03), 0.39, 0.95, -0.025]]);
}
export function fogQuadGeo(): THREE.BufferGeometry { return merge([[new THREE.PlaneGeometry(1, 1), 0, 0.5, 0]]); }
