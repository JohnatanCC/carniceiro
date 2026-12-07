import * as THREE from 'three';
import { H } from '../sim/map';
import { FENCE_LIFE, FENCE_SINK, WIRE_LIFE, type Wire } from '../sim/zelador';

/** Barbed wire in a tangle, light on nothing: the meshes tint it (rust for the trail, red for a burst). */
function wireTexture(dense = false): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; let s = dense ? 23 : 7;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  if (dense) {
    // a fence: taut strands across and up, close together, every one barbed; the tangle below goes over them
    for (let k = 0; k < 6; k++) {
      const y = 5 + k * 10.6 + (r() - 0.5) * 4, x = 5 + k * 10.6 + (r() - 0.5) * 4;
      g.strokeStyle = k % 2 ? '#ffffff' : '#c4c4c4'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(32, y + (r() - 0.5) * 6, 64, y); g.stroke();
      g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + (r() - 0.5) * 6, 32, x, 64); g.stroke();
      for (let u = 3; u < 64; u += 9) { g.fillStyle = '#ffffff'; g.fillRect(u + (r() * 3 | 0), y - 2, 1, 4); g.fillRect(x - 2, u + (r() * 3 | 0), 4, 1); }
    }
  }
  for (let k = 0; k < (dense ? 13 : 9); k++) {
    // a strand from one edge to another, sagging, a barb every few pixels
    const x0 = r() * 64, y0 = r() < 0.5 ? 0 : 64 * r(), x1 = r() * 64, y1 = 64, bx = 32 + (r() - 0.5) * 50, by = 32 + (r() - 0.5) * 50;
    g.strokeStyle = k % 3 === 0 ? '#ffffff' : '#b9b9b9'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(bx, by, x1, y1); g.stroke();
    for (let u = 0.08; u < 1; u += 0.13) {
      const x = (1 - u) ** 2 * x0 + 2 * u * (1 - u) * bx + u * u * x1, y = (1 - u) ** 2 * y0 + 2 * u * (1 - u) * by + u * u * y1, a = r() * Math.PI;
      g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - Math.cos(a) * 3, y - Math.sin(a) * 3); g.lineTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** a quarter turn for each cell, always the same one: the tangle does not repeat down a corridor nor flicker */
const turn = (cx: number, cz: number) => ((cx * 7 + cz * 13) & 3) * Math.PI / 2;

/**
 * Wire over the screen (the end of the Zelador's kill): strands that come in from every edge and close on the middle.
 * A child of the camera, drawn over the world.
 */
export class WireVeil {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh; private tex: THREE.Texture; private own: boolean; private k = 0;
  private strands: { x: number; y: number; rot: number; len: number; w: number; from: number }[] = [];
  constructor(tex?: THREE.Texture, n = 34) {
    this.own = !tex; this.tex = tex ?? wireTexture();
    let s = 11; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < n; i++) {
      // a point on the border of the screen (a square of side 2), a strand from there toward the middle, a little off
      const u = (i + r() * 0.8) / n * 4, side = Math.floor(u) % 4, v = (u % 1) * 2 - 1;
      const x = side === 0 ? v : side === 1 ? 1.05 : side === 2 ? -v : -1.05, y = side === 0 ? 1.05 : side === 1 ? -v : side === 2 ? -1.05 : v;
      this.strands.push({ x, y, rot: Math.atan2(-y, -x) + (r() - 0.5) * 0.9, len: 0.75 + r() * 0.6, w: 0.3 + r() * 0.25, from: r() * 0.55 });
    }
    const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, color: 0xc2201a, transparent: true, alphaTest: 0.35, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    this.group.add(this.mesh); this.group.visible = false; this.group.position.z = -0.3;
  }
  /** how far the longest strand has come in, in screen halves (tests) */
  reach(): number { return Math.max(0, ...this.strands.map((st) => st.len * this.grown(st.from))); }
  private grown(from: number) { const g = Math.max(0, Math.min(1, (this.k - from) / (1 - from) * 1.6)); return g * g * (3 - 2 * g); }
  /** `k` 0..1 how closed it is; `aspect` and `fov` (degrees, vertical) of the camera it hangs from */
  update(k: number, aspect: number, fov: number) {
    this.k = Number.isFinite(k) ? Math.max(0, Math.min(1, k)) : 0; this.group.visible = this.k > 0.001;
    if (!this.group.visible) return;
    const hh = 0.3 * Math.tan((fov * Math.PI) / 360), hw = hh * aspect, z = new THREE.Vector3(0, 0, 1);
    this.strands.forEach((st, i) => {
      const g = this.grown(st.from);
      this.mesh.setMatrixAt(i, _m.compose(_p.set(st.x * hw, st.y * hh, 0), _q.setFromAxisAngle(z, st.rot), _s.set(Math.max(1e-4, st.len * g * hw), st.w * hh, 1)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); if (this.own) this.tex.dispose(); }
}

/**
 * The Zelador's wire as everyone sees it: the trail lying on the floor (rusty), a burst's wire (red, with thorns that
 * shoot up as it comes) and the fences (red, floor to ceiling, rising and sinking).
 */
export class WiresView {
  readonly group = new THREE.Group();
  readonly trail: THREE.InstancedMesh; readonly red: THREE.InstancedMesh; readonly thorns: THREE.InstancedMesh; readonly fence: THREE.InstancedMesh;
  private tex: THREE.Texture; private tall: THREE.Texture; private own: boolean;

  /** `tex`: another wire texture (tests run without a canvas); `cap`: the most cells of each kind it draws */
  constructor(tex?: THREE.Texture, private cap = 200) {
    this.own = !tex; this.tex = tex ?? wireTexture();
    this.tall = tex ? tex.clone() : wireTexture(true); this.tall.repeat.set(1, 3); this.tall.needsUpdate = !!this.tall.image;
    const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
    const mat = (map: THREE.Texture, color: number, emissive: number) => new THREE.MeshLambertMaterial({ map, color, emissive, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.InstancedMesh(g, m, cap); x.count = 0; x.frustumCulled = false; this.group.add(x); return x; };
    this.trail = mesh(flat, mat(this.tex, 0xa3978a, 0x14110f));
    this.red = mesh(flat, mat(this.tex, 0xd8281e, 0x4a0c08));
    this.thorns = mesh(new THREE.BoxGeometry(0.8, 1, 0.8).translate(0, 0.5, 0), mat(this.tex, 0xd8281e, 0x4a0c08));
    this.fence = mesh(new THREE.BoxGeometry(0.96, H, 0.96), mat(this.tall, 0xd8281e, 0x5a0e09));
  }
  private put(mesh: THREE.InstancedMesh, x: number, y: number, z: number, rot: number, sy: number, sxz = 1) {
    if (mesh.count >= this.cap) return;
    mesh.setMatrixAt(mesh.count++, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, rot), _s.set(sxz, sy, sxz)));
  }
  /** `wires` and `fences` as wireList and fenceList read them from the world. */
  update(wires: Wire[], fences: { level: number; cx: number; cz: number; t: number }[]) {
    this.trail.count = this.red.count = this.thorns.count = this.fence.count = 0;
    for (const w of wires) {
      const x = w.cx + 0.5, z = w.cz + 0.5, y = w.level * H, rot = turn(w.cx, w.cz);
      // old wire draws in on itself before it goes
      const fade = Math.min(1, Math.max(0.2, (WIRE_LIFE - w.t) / 2));
      this.put(w.red ? this.red : this.trail, x, y + 0.035 + ((w.cx + w.cz) & 1) * 0.004, z, rot, 1, fade);
      // red wire leaps to 0.9 m in 0.15 s and settles at 0.3 m
      if (w.red) this.put(this.thorns, x, y, z, rot, w.t < 0.15 ? 0.1 + 0.8 * (w.t / 0.15) : 0.3 + 0.6 * Math.exp(-(w.t - 0.15) * 5), fade);
    }
    for (const f of fences) {
      const up = Math.max(0.02, Math.min(1, f.t / 0.35, (FENCE_LIFE - f.t) / FENCE_SINK));
      this.put(this.fence, f.cx + 0.5, f.level * H + (H / 2) * up, f.cz + 0.5, turn(f.cx, f.cz), up);
    }
    for (const m of [this.trail, this.red, this.thorns, this.fence]) m.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    for (const m of [this.trail, this.red, this.thorns, this.fence]) { (m.material as THREE.Material).dispose(); m.dispose(); }
    this.trail.geometry.dispose(); this.thorns.geometry.dispose(); this.fence.geometry.dispose(); this.tall.dispose();
    if (this.own) this.tex.dispose();
  }
}
