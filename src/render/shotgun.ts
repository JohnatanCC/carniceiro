import * as THREE from 'three';
import { RELOAD_TIME, type Gun } from '../sim/game';
import { springTo, type Spring } from './anim';
import type { BBModel } from './bbmodel';
import type { SonKind } from '../sim/sonhadores';
import { sonModelo, sonTextura } from './sonhador';
import { Peca, recorte, dobrar } from './primeiraPessoa';

/**
 * Sawn-off double-barrelled shotgun held at the lower right of the view, in the dreamer's own hands (their forearms
 * cut out of their Blockbench model: the sleeves and the skin are theirs). Built at about a quarter scale and distance so
 * it looks the same but stays inside the player's body radius (it never pokes through walls).
 */
export const SCALE = 0.3;
/** Break-open angle (rad) at a moment of the reload: opens fast, stays open, snaps shut at the end. */
export function breakAngle(reloading: number): number {
  if (reloading <= 0) return 0;
  const f = 1 - reloading / RELOAD_TIME; // 0 → 1 through the reload
  const open = 0.75;
  if (f < 0.2) return open * (f / 0.2);
  if (f < 0.8) return open;
  return open * (1 - (f - 0.8) / 0.2);
}

/** a canvas texture where there is a DOM (the tests have none: plain colour then) */
function pintar(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return null;
  draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
/** walnut, the grain running along */
const madeira = () => pintar(16, 64, (g) => {
  g.fillStyle = '#5b3a22'; g.fillRect(0, 0, 16, 64);
  for (let x = 0; x < 16; x++) for (let y = 0; y < 64; y++) {
    const v = Math.sin(x * 1.7 + Math.sin(y * 0.21 + x) * 1.8) * 0.5 + 0.5, k = 0.75 + v * 0.35 + (Math.random() - 0.5) * 0.08;
    g.fillStyle = `rgb(${Math.round(91 * k)},${Math.round(58 * k)},${Math.round(34 * k)})`; g.fillRect(x, y, 1, 1);
  }
});
/** blued steel, worn lighter along the edges */
const aco = () => pintar(16, 16, (g) => {
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15, k = (edge ? 1.45 : 1) * (0.9 + Math.random() * 0.16);
    g.fillStyle = `rgb(${Math.round(40 * k)},${Math.round(43 * k)},${Math.round(50 * k)})`; g.fillRect(x, y, 1, 1);
  }
});
/** the muzzle flash: a hot core and ragged spikes */
const estrela = () => pintar(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,250,230,1)'); r.addColorStop(0.25, 'rgba(255,200,110,0.95)'); r.addColorStop(0.6, 'rgba(255,120,30,0.35)'); r.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,210,140,0.8)';
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + Math.random() * 0.3, l = 18 + Math.random() * 13; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * l, 32 + Math.sin(a) * l); g.stroke(); }
});
const nevoa = () => pintar(32, 32, (g) => {
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  r.addColorStop(0, 'rgba(200,196,190,0.9)'); r.addColorStop(0.6, 'rgba(160,156,150,0.4)'); r.addColorStop(1, 'rgba(140,140,140,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
});

interface Puff { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; vx: number; vy: number; vz: number }
interface Shell { m: THREE.Mesh; t: number; v: THREE.Vector3; spin: THREE.Vector3 }
const SMOKE_LIFE = 0.8, SHELL_LIFE = 0.7;
/** the hands against the gun: the model's are drawn big for being seen from afar */
const MAO = 0.62;

export class ShotgunView {
  readonly group = new THREE.Group();
  private pivot = new THREE.Group();
  private barrels = new THREE.Group();
  private flash: THREE.Mesh; private flashSide: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private light = new THREE.PointLight(0xffc27a, 0, 12, 1.4);
  private shells: THREE.Mesh[] = [];
  private spent: Shell[] = []; private puffs: Puff[] = [];
  private lagY: Spring = { x: 0, v: 0 }; private lagX: Spring = { x: 0, v: 0 };
  private kick = 0; private kickRoll = 0; private flashT = 0; private sway = 0; private bobT = 0; private lastReload = 0;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  private maoDir: Peca | null = null; private maoEsq: Peca | null = null;

  /** `quem`: whose hands hold it (none: the gun alone, as in the showcase); `from`: another model in place of theirs (tests) */
  constructor(quem?: SonKind, from?: BBModel) {
    const tex = (t: THREE.Texture | null) => { if (t) this.texs.push(t); return t; };
    const woodTex = tex(madeira()), steelTex = tex(aco()), starTex = tex(estrela()), smokeTex = tex(nevoa());
    const metal = new THREE.MeshLambertMaterial({ color: steelTex ? 0xffffff : 0x25272a, map: steelTex, emissive: 0x060708 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x141518, emissive: 0x030304 });
    const wood = new THREE.MeshLambertMaterial({ color: woodTex ? 0xffffff : 0x5a3a22, map: woodTex, emissive: 0x140b05 });
    const brass = new THREE.MeshLambertMaterial({ color: 0x8a1f1a, emissive: 0x200605 });
    const gold = new THREE.MeshLambertMaterial({ color: 0xb08a3a, emissive: 0x2a1e08 });
    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffe0b0, map: starTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    this.mats.push(metal, dark, wood, brass, gold, this.flashMat);
    const box = new THREE.BoxGeometry(1, 1, 1), tube = new THREE.CylinderGeometry(1, 1, 1, 12), plane = new THREE.PlaneGeometry(1, 1);
    this.geos.push(box, tube, plane);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, p: [number, number, number], s: [number, number, number], rx = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(...p); o.scale.set(...s); o.rotation.x = rx; parent.add(o); return o;
    };
    // hinge at the front of the receiver: the barrels rotate down about it when broken open
    const hinge = new THREE.Group(); hinge.position.set(0, 0, -0.1); this.pivot.add(hinge); hinge.add(this.barrels);
    for (const x of [-0.016, 0.016]) {
      mesh(tube, metal, this.barrels, [x, 0, -0.2], [0.016, 0.4, 0.016], Math.PI / 2);
      mesh(tube, dark, this.barrels, [x, 0, -0.401], [0.011, 0.004, 0.011], Math.PI / 2);   // the bores
    }
    mesh(box, metal, this.barrels, [0, 0.017, -0.2], [0.008, 0.007, 0.4]); // rib
    mesh(box, gold, this.barrels, [0, 0.023, -0.39], [0.005, 0.005, 0.005]); // bead
    mesh(box, metal, this.barrels, [0, 0, -0.37], [0.07, 0.036, 0.014]); // the band at the muzzle
    mesh(box, metal, this.barrels, [0, -0.012, -0.05], [0.04, 0.022, 0.1]); // lug under the chambers
    mesh(box, wood, this.barrels, [0, -0.022, -0.13], [0.052, 0.036, 0.17]); // forend
    mesh(box, metal, this.barrels, [0, -0.04, -0.13], [0.01, 0.004, 0.08]); // its latch
    for (const x of [-0.016, 0.016]) this.shells.push(mesh(tube, brass, this.barrels, [x, 0, 0.02], [0.014, 0.05, 0.014], Math.PI / 2));
    mesh(box, metal, this.pivot, [0, 0, -0.04], [0.062, 0.052, 0.13]); // receiver
    for (const x of [-0.0315, 0.0315]) mesh(box, dark, this.pivot, [x, -0.004, -0.045], [0.002, 0.03, 0.09]); // side plates
    for (const x of [-0.014, 0.014]) { const h = mesh(box, metal, this.pivot, [x, 0.031, 0.022], [0.008, 0.022, 0.01]); h.rotation.x = -0.45; } // hammers
    mesh(box, metal, this.pivot, [0, 0.03, -0.01], [0.01, 0.006, 0.035]); // top lever
    mesh(box, wood, this.pivot, [0, -0.035, 0.08], [0.045, 0.05, 0.16], -0.25); // grip
    mesh(box, wood, this.pivot, [0, -0.06, 0.24], [0.05, 0.08, 0.2], -0.12); // stock
    mesh(box, dark, this.pivot, [0, -0.072, 0.34], [0.052, 0.085, 0.012], -0.12); // butt plate
    mesh(box, metal, this.pivot, [0, -0.042, 0.0], [0.012, 0.004, 0.05]); // trigger guard, bottom
    mesh(box, metal, this.pivot, [0, -0.034, 0.025], [0.012, 0.018, 0.004]);
    mesh(box, gold, this.pivot, [0, -0.032, 0.002], [0.004, 0.016, 0.004], 0.3); // trigger
    // the flash: a star at the muzzle facing the eye, and a tongue of fire along the line of fire
    this.flash = mesh(plane, this.flashMat, this.pivot, [0, 0, -0.56], [0.34, 0.34, 1]);
    this.flashSide = mesh(plane, this.flashMat, this.pivot, [0, 0, -0.62], [0.12, 0.38, 1]); this.flashSide.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    this.light.position.set(0, 0.05, -0.65); this.pivot.add(this.light);
    // the smoke and the spent shells: a few kept ready
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xcfcac2, map: smokeTex, transparent: true, opacity: 0, depthWrite: false, fog: false });
      this.mats.push(mat);
      const m = mesh(plane, mat, this.group, [0, 0, 0], [0.1, 0.1, 1]); m.visible = false;
      this.puffs.push({ m, mat, t: SMOKE_LIFE, vx: 0, vy: 0, vz: 0 });
    }
    for (let i = 0; i < 2; i++) { const m = mesh(tube, brass, this.pivot, [0, 0, 0], [0.014, 0.05, 0.014]); m.visible = false; this.spent.push({ m, t: SHELL_LIFE, v: new THREE.Vector3(), spin: new THREE.Vector3() }); }
    // the hands: the right one round the grip, the left under the fore-end (it goes down with the barrels)
    if (quem || from) {
      const m = from ?? sonModelo(quem!), mat = new THREE.MeshLambertMaterial({ map: sonTextura(quem ?? 'denis', m), emissive: 0x0b0a09 });
      this.mats.push(mat);
      // the model faces the way the eye looks: its +x is the right of the view
      this.maoDir = new Peca(recorte(m, ['antebraco_esq']), mat, [4.3, 13, -0.2]);
      this.maoDir.group.position.set(0.006, -0.04, 0.09); this.maoDir.group.rotation.set(-0.3, 0, 0); this.maoDir.group.scale.setScalar(MAO);
      dobrar(this.maoDir.bb, 'antebraco_esq', 'mao_esq', new THREE.Vector3(0.38, -0.55, 1).applyQuaternion(this.maoDir.group.quaternion.clone().invert()));
      this.pivot.add(this.maoDir.group);
      this.maoEsq = new Peca(recorte(m, ['antebraco_dir'], ['arma']), mat, [-4.3, 13, -0.2]);
      this.maoEsq.group.position.set(0.012, -0.058, -0.16); this.maoEsq.group.rotation.set(0, 0, Math.PI / 2); this.maoEsq.group.scale.setScalar(MAO);
      dobrar(this.maoEsq.bb, 'antebraco_dir', 'mao_dir', new THREE.Vector3(-0.75, -0.6, 0.8).applyQuaternion(this.maoEsq.group.quaternion.clone().invert()));
      this.barrels.add(this.maoEsq.group);
    }
    this.group.add(this.pivot);
    this.group.scale.setScalar(SCALE);
    this.group.position.set(0.075, -0.07, -0.14);
    this.group.rotation.y = 0.06;
    this.group.traverse((o) => { o.renderOrder = 2; });
  }

  onShot() {
    this.kick = 1; this.kickRoll = (Math.random() - 0.5) * 0.16; this.flashT = 0.075;
    this.flash.rotation.z = Math.random() * Math.PI; this.flashSide.scale.y = 0.3 + Math.random() * 0.15;
    // a puff from each barrel, out ahead and rising
    let n = 0;
    for (const p of this.puffs) {
      if (p.t < SMOKE_LIFE || n >= 3) continue;
      p.t = 0; p.m.visible = true; p.m.position.set((Math.random() - 0.5) * 0.04, 0.01, -0.5 - n * 0.06);
      p.vx = (Math.random() - 0.5) * 0.08; p.vy = 0.06 + Math.random() * 0.05; p.vz = -0.25 - Math.random() * 0.2; p.m.rotation.z = Math.random() * Math.PI; n++;
    }
  }

  /** where the hands are (the view's metres), null without hands */
  maos() {
    this.group.updateMatrixWorld(true);
    const at = (p: Peca | null, b: string) => { const o = p?.bb.bones.get(b); return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
    return { dir: at(this.maoDir, 'mao_esq'), esq: at(this.maoEsq, 'mao_dir') };
  }
  cartuchosNoAr() { return this.spent.filter((s) => s.t < SHELL_LIFE).length; }
  fumacaNoAr() { return this.puffs.filter((p) => p.t < SMOKE_LIFE).length; }
  clarao() { return this.flashMat.opacity; }

  /** `turn` = how fast the view turns (rad/s, yaw and pitch): the gun trails behind it a little, with weight. */
  update(dt: number, gun: Gun, moving: boolean, running: boolean, visible: boolean, turn = { yaw: 0, pitch: 0 }) {
    this.group.visible = visible;
    this.kick = Math.max(0, this.kick - dt * 4.5);
    this.flashT = Math.max(0, this.flashT - dt);
    this.flashMat.opacity = this.flashT > 0 ? Math.min(1, this.flashT / 0.04) : 0;
    this.light.intensity = this.flashT > 0 ? 30 : 0; // kept in the scene: toggling visible would recompile every lit shader
    if (moving) this.bobT += dt * (running ? 11 : 7);
    this.sway += ((running ? 1 : 0) - this.sway) * Math.min(1, dt * 6);
    const clampTo = (v: number, a: number) => Math.max(-a, Math.min(a, v));
    springTo(this.lagY, clampTo(-turn.yaw * 0.03, 0.12), dt, 70, 0.55); springTo(this.lagX, clampTo(-turn.pitch * 0.03, 0.08), dt, 70, 0.55);
    const k = this.kick * this.kick, open = breakAngle(gun.reloading);
    // breaking it open throws out what was fired
    if (gun.reloading > 0 && this.lastReload <= 0) {
      const fired = Math.max(0, Math.min(2, 2 - gun.loaded));
      for (let i = 0; i < fired; i++) {
        const s = this.spent[i]; s.t = 0; s.m.visible = true; s.m.position.set(i ? 0.016 : -0.016, 0.01, -0.07); s.m.rotation.set(Math.PI / 2, 0, 0);
        s.v.set(0.25 + Math.random() * 0.25, 0.55 + Math.random() * 0.2, 0.55 + Math.random() * 0.2); s.spin.set(8 + Math.random() * 6, Math.random() * 4, 6 + Math.random() * 4);
      }
    }
    this.lastReload = gun.reloading;
    for (const s of this.spent) {
      if (s.t >= SHELL_LIFE) continue;
      s.t += dt; s.v.y -= 3 * dt; s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt; s.m.rotation.z += s.spin.z * dt;
      if (s.t >= SHELL_LIFE) s.m.visible = false;
    }
    for (const p of this.puffs) {
      if (p.t >= SMOKE_LIFE) continue;
      p.t += dt; const f = p.t / SMOKE_LIFE;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.vz *= Math.max(0, 1 - dt * 3);
      p.m.scale.setScalar(0.1 + f * 0.35); p.m.rotation.z += dt * 0.6;
      p.mat.opacity = 0.45 * (1 - f) * Math.min(1, p.t / 0.05);
      if (p.t >= SMOKE_LIFE) { p.m.visible = false; p.mat.opacity = 0; }
    }
    // shells only show while the gun is open and after they went in
    this.barrels.rotation.x = -open;
    for (const [i, s] of this.shells.entries()) s.visible = open > 0.05 && (gun.reloading < RELOAD_TIME * 0.5 ? i < Math.min(2, gun.loaded + gun.reserve) : i < gun.loaded);
    const bob = moving ? Math.sin(this.bobT) * 0.012 : 0;
    this.pivot.position.set(bob * 0.6 - this.sway * 0.04, Math.abs(bob) - this.sway * 0.05 - open * 0.06 + k * 0.02, k * 0.14);
    this.pivot.rotation.set(k * 0.5 + open * 0.35 - this.sway * 0.25 + this.lagX.x, this.sway * 0.5 + this.lagY.x, -open * 0.3 + this.sway * 0.2 + this.lagY.x * 0.6 + k * this.kickRoll);
  }
  dispose() {
    this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); this.texs.forEach((t) => t.dispose());
    this.maoDir?.dispose(); this.maoEsq?.dispose();
  }
}
