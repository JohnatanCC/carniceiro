import * as THREE from 'three';
import { H } from '../sim/map';
import { WALL_OFF, type Hand } from '../sim/hands';

export interface HandsLike { hands: { list: Hand[] }; player: { x: number; y: number; z: number } }

/** forearm, palm, finger phalanges (m) */
const L_FORE = 0.5, L_PALM = 0.11, L_F1 = 0.1, L_F2 = 0.08, TOTAL = L_FORE + L_PALM + L_F1 + L_F2;
const FINGER_X = [-0.036, -0.012, 0.012, 0.036], FINGER_LEN = [0.85, 1.05, 1, 0.8];
/** height of a wall hand above its floor */
const WALL_Y = 1.0;
/** how far out each state pushes the arm (fraction of its length) and how fast it gets there (per s) */
const OUT: Record<Hand['state'], [number, number]> = { hidden: [-0.06, 0.8], emerging: [0.45, 1.2], grab: [1, 4], retract: [-0.06, 3], gone: [-0.06, 3] };
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _inv = new THREE.Quaternion();

interface Finger { j1: THREE.Object3D; j2: THREE.Object3D; phase: number }
interface View { root: THREE.Group; arm: THREE.Group; fingers: Finger[]; thumb: Finger; tip: THREE.Object3D; pool: THREE.Mesh; poolMat: THREE.MeshBasicMaterial; skin: THREE.MeshLambertMaterial; plane: THREE.Plane; k: number; t: number }

const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** A Mão: thin pale arms with long fingers coming out of a dark pool (floor) or crack (wall). */
export class HandsView {
  readonly group = new THREE.Group();
  private views: View[] = [];
  private box = new THREE.BoxGeometry(1, 1, 1);
  private disc = new THREE.CircleGeometry(1, 20);

  constructor(private g: HandsLike, smoke?: THREE.Texture) {
    for (const _h of g.hands.list) this.views.push(this.build(smoke));
  }
  private seg(parent: THREE.Object3D, mat: THREE.Material, w: number, len: number, d: number) {
    const m = new THREE.Mesh(this.box, mat); m.scale.set(w, len, d); m.position.y = len / 2; parent.add(m);
  }
  private finger(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, s: number, phase: number): Finger {
    const j1 = new THREE.Object3D(); j1.position.set(x, y, 0); parent.add(j1); this.seg(j1, mat, 0.017, L_F1 * s, 0.017);
    const j2 = new THREE.Object3D(); j2.position.y = L_F1 * s; j1.add(j2); this.seg(j2, mat, 0.014, L_F2 * s, 0.014);
    return { j1, j2, phase };
  }
  private build(smoke?: THREE.Texture): View {
    const plane = new THREE.Plane();
    const skin = new THREE.MeshLambertMaterial({ color: 0xd2c6b6, emissive: 0x3a302a, clippingPlanes: [plane] });
    const poolMat = new THREE.MeshBasicMaterial({ color: 0x050302, map: smoke ?? null, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const root = new THREE.Group(), arm = new THREE.Group();
    const pool = new THREE.Mesh(this.disc, poolMat); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.012; pool.renderOrder = 1;
    root.add(pool, arm);
    this.seg(arm, skin, 0.055, L_FORE, 0.05);
    const wrist = new THREE.Object3D(); wrist.position.y = L_FORE; arm.add(wrist); this.seg(wrist, skin, 0.09, L_PALM, 0.028);
    const fingers = FINGER_X.map((x, i) => this.finger(wrist, skin, x, L_PALM, FINGER_LEN[i], i * 1.7));
    const thumb = this.finger(wrist, skin, -0.05, L_PALM * 0.35, 0.7, 9); thumb.j1.rotation.z = 0.7;
    const tip = new THREE.Object3D(); tip.position.y = L_F2 * FINGER_LEN[1]; fingers[1].j2.add(tip);
    this.group.add(root);
    return { root, arm, fingers, thumb, tip, pool, poolMat, skin, plane, k: OUT.hidden[0], t: Math.random() * 10 };
  }

  update(dt: number) {
    const p = this.g.player;
    this.g.hands.list.forEach((h, i) => {
      const v = this.views[i], s = h.spot, y0 = s.level * H;
      v.t += dt;
      // place on the floor or on the wall face, the arm's +Y pointing out of the surface
      if (s.mount === 'floor') { v.root.position.set(s.x, y0, s.z); v.root.quaternion.identity(); v.plane.set(UP, -y0); }
      else {
        const fx = s.x - s.nx * WALL_OFF, fz = s.z - s.nz * WALL_OFF;
        v.root.position.set(fx, y0 + WALL_Y, fz);
        v.root.quaternion.setFromUnitVectors(UP, _v.set(s.nx, 0, s.nz));
        v.plane.set(_v, -(s.nx * fx + s.nz * fz));
      }
      v.root.visible = Math.hypot(p.x - s.x, p.z - s.z) < 35 && Math.abs(p.y - y0) < 4;
      const [to, rate] = OUT[h.state];
      v.k = approach(v.k, to, rate * dt);
      v.poolMat.opacity = approach(v.poolMat.opacity, h.state === 'gone' ? 0 : 0.85, (h.state === 'gone' ? 2 : 1) * dt);
      v.pool.scale.setScalar(0.42 + 0.14 * Math.max(0, v.k));
      v.arm.position.y = TOTAL * v.k - TOTAL;
      // sway while it waits; reach for the player while grabbing
      const t = v.t, grab = Math.max(0, Math.min(1, (v.k - 0.45) / 0.55));
      _q.setFromEuler(new THREE.Euler(0.22 * Math.sin(t * 0.9 + 1), 0.4 * Math.sin(t * 0.5), 0.25 * Math.sin(t * 1.3)));
      if (grab > 0) {
        v.root.updateMatrixWorld();
        _inv.copy(v.root.quaternion).invert();
        _v.set(p.x - v.root.position.x, p.y + 0.9 - v.root.position.y, p.z - v.root.position.z).applyQuaternion(_inv).normalize();
        if (_v.angleTo(UP) > 1.1) _v.lerp(UP, 1 - 1.1 / _v.angleTo(UP)).normalize();
        _q2.setFromUnitVectors(UP, _v); _q.slerp(_q2, grab);
      }
      v.arm.quaternion.copy(_q);
      const curl = h.state === 'grab' ? 0.75 : h.state === 'emerging' ? 0.35 + 0.35 * Math.sin(t * 5) : 0.6;
      for (const f of v.fingers) {
        const c = h.state === 'emerging' ? curl + 0.3 * Math.sin(t * 7 + f.phase) : curl;
        f.j1.rotation.x = -c; f.j2.rotation.x = -c * 1.2;
      }
      v.thumb.j1.rotation.x = -curl * 0.8;
    });
  }
  /** World position of the middle fingertip (tests). */
  tip(i: number): THREE.Vector3 { const v = this.views[i]; v.root.updateMatrixWorld(true); return v.tip.getWorldPosition(new THREE.Vector3()); }
  poolOpacity(i: number): number { return this.views[i].poolMat.opacity; }
  dispose() { this.box.dispose(); this.disc.dispose(); for (const v of this.views) { v.skin.dispose(); v.poolMat.dispose(); } }
}
