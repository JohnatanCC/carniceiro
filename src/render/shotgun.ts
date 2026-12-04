import * as THREE from 'three';
import { RELOAD_TIME, type Gun } from '../sim/game';
import { springTo, type Spring } from './anim';

/**
 * Sawn-off double-barrelled shotgun held at the lower right of the view. Built at about a quarter scale and distance so it looks
 * the same but stays inside the player's body radius (it never pokes through walls).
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

export class ShotgunView {
  readonly group = new THREE.Group();
  private pivot = new THREE.Group();
  private barrels = new THREE.Group();
  private flash: THREE.Mesh;
  private flashMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  private light = new THREE.PointLight(0xffc27a, 0, 9, 1.6);
  private shells: THREE.Mesh[] = [];
  private lagY: Spring = { x: 0, v: 0 }; private lagX: Spring = { x: 0, v: 0 };
  private kick = 0; private flashT = 0; private sway = 0; private bobT = 0;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor() {
    const metal = new THREE.MeshLambertMaterial({ color: 0x25272a, emissive: 0x060708 });
    const wood = new THREE.MeshLambertMaterial({ color: 0x5a3a22, emissive: 0x140b05 });
    const brass = new THREE.MeshLambertMaterial({ color: 0x8a1f1a, emissive: 0x200605 });
    this.mats.push(metal, wood, brass, this.flashMat);
    const box = new THREE.BoxGeometry(1, 1, 1), tube = new THREE.CylinderGeometry(1, 1, 1, 10), plane = new THREE.PlaneGeometry(1, 1);
    this.geos.push(box, tube, plane);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, p: [number, number, number], s: [number, number, number], rx = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(...p); o.scale.set(...s); o.rotation.x = rx; parent.add(o); return o;
    };
    // hinge at the front of the receiver: the barrels rotate down about it when broken open
    const hinge = new THREE.Group(); hinge.position.set(0, 0, -0.1); this.pivot.add(hinge); hinge.add(this.barrels);
    for (const x of [-0.016, 0.016]) mesh(tube, metal, this.barrels, [x, 0, -0.2], [0.016, 0.4, 0.016], Math.PI / 2);
    mesh(box, metal, this.barrels, [0, 0.017, -0.2], [0.006, 0.006, 0.4]); // rib
    mesh(box, wood, this.barrels, [0, -0.02, -0.12], [0.05, 0.035, 0.18]); // forend
    for (const x of [-0.016, 0.016]) this.shells.push(mesh(tube, brass, this.barrels, [x, 0, 0.02], [0.014, 0.05, 0.014], Math.PI / 2));
    mesh(box, metal, this.pivot, [0, 0, -0.04], [0.06, 0.05, 0.13]); // receiver
    mesh(box, wood, this.pivot, [0, -0.035, 0.08], [0.045, 0.05, 0.16], -0.25); // grip
    mesh(box, wood, this.pivot, [0, -0.06, 0.24], [0.05, 0.08, 0.2], -0.12); // stock
    mesh(box, metal, this.pivot, [0, -0.04, 0.0], [0.012, 0.03, 0.04]); // trigger guard
    this.flash = mesh(plane, this.flashMat, this.pivot, [0, 0, -0.56], [0.22, 0.22, 1]);
    this.light.position.set(0, 0.05, -0.65); this.pivot.add(this.light);
    this.group.add(this.pivot);
    this.group.scale.setScalar(SCALE);
    this.group.position.set(0.075, -0.07, -0.14);
    this.group.rotation.y = 0.06;
    this.group.traverse((o) => { o.renderOrder = 2; });
  }

  onShot() { this.kick = 1; this.flashT = 0.07; this.flash.rotation.z = Math.random() * Math.PI; }

  /** `turn` = how fast the view turns (rad/s, yaw and pitch): the gun trails behind it a little, with weight. */
  update(dt: number, gun: Gun, moving: boolean, running: boolean, visible: boolean, turn = { yaw: 0, pitch: 0 }) {
    this.group.visible = visible;
    this.kick = Math.max(0, this.kick - dt * 5);
    this.flashT = Math.max(0, this.flashT - dt);
    this.flashMat.opacity = this.flashT > 0 ? 1 : 0;
    this.light.intensity = this.flashT > 0 ? 18 : 0; // kept in the scene: toggling visible would recompile every lit shader
    if (moving) this.bobT += dt * (running ? 11 : 7);
    this.sway += ((running ? 1 : 0) - this.sway) * Math.min(1, dt * 6);
    const clampTo = (v: number, a: number) => Math.max(-a, Math.min(a, v));
    springTo(this.lagY, clampTo(-turn.yaw * 0.03, 0.12), dt, 70, 0.55); springTo(this.lagX, clampTo(-turn.pitch * 0.03, 0.08), dt, 70, 0.55);
    const k = this.kick * this.kick, open = breakAngle(gun.reloading);
    this.barrels.rotation.x = -open;
    // shells only show while the gun is open and after they went in
    for (const [i, s] of this.shells.entries()) s.visible = open > 0.05 && (gun.reloading < RELOAD_TIME * 0.5 ? i < Math.min(2, gun.loaded + gun.reserve) : i < gun.loaded);
    const bob = moving ? Math.sin(this.bobT) * 0.012 : 0;
    this.pivot.position.set(bob * 0.6 - this.sway * 0.04, Math.abs(bob) - this.sway * 0.05 - open * 0.06, k * 0.09);
    this.pivot.rotation.set(k * 0.35 + open * 0.35 - this.sway * 0.25 + this.lagX.x, this.sway * 0.5 + this.lagY.x, -open * 0.3 + this.sway * 0.2 + this.lagY.x * 0.6);
  }
  dispose() { this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); }
}
