import * as THREE from 'three';
import { buildBB, BB_SCALE, type BBModel, type BBMesh, type V3 } from './bbmodel';
import { springTo, smoothNoise, type Spring } from './anim';
import type { PesState } from '../sim/mrules';
import { carniceiroModelo, carniceiroTexturas } from './carniceiro';
import { zeladorModelo, zeladorTextura } from './zelador';

/**
 * The body seen from inside it: pieces cut out of the characters' own Blockbench models (so what is changed in the
 * file shows here too), held in front of the camera. Like the shotgun they are built at a fraction of their size and
 * as close to the eye, so they look the same and never poke through a wall.
 */
export const FP_ESCALA = 0.3;

/** The bones under `raizes` (each with all below it, but nothing under the bones in `sem`) and their cubes. */
export function recorte(m: BBModel, raizes: string[], sem: string[] = []): BBModel {
  const keep = new Map<number, number>(), bones: BBModel['bones'] = [];
  const kept = (i: number): boolean => {
    for (let j = i; j >= 0; j = m.bones[j].parent) { if (sem.includes(m.bones[j].name)) return false; if (raizes.includes(m.bones[j].name)) return true; }
    return false;
  };
  m.bones.forEach((b, i) => {
    if (!kept(i)) return;
    keep.set(i, bones.length);
    bones.push({ ...b, parent: keep.get(b.parent) ?? -1 });
  });
  const cubes = m.cubes.filter((c) => keep.has(c.bone)).map((c) => ({ ...c, bone: keep.get(c.bone)! }));
  return { ...m, bones, cubes };
}

/** A cut-out piece as one mesh, `centro` (Blockbench units) at the origin of its group. */
export class Peca {
  readonly group = new THREE.Group();
  readonly bb: BBMesh;
  constructor(m: BBModel, mat: THREE.Material, centro: V3) {
    this.bb = buildBB(m, mat);
    this.bb.mesh.position.set(-centro[0] * BB_SCALE, -centro[1] * BB_SCALE, -centro[2] * BB_SCALE);
    this.group.add(this.bb.mesh);
  }
  /** turns a bone from its rest pose (radians, about its own axes) */
  girar(nome: string, x: number, y = 0, z = 0) {
    const b = this.bb.bones.get(nome), r = this.bb.rest.get(nome);
    if (b && r) b.quaternion.copy(r.q).multiply(_q.setFromEuler(_e.set(x, y, z)));
  }
  dispose() { this.bb.mesh.geometry.dispose(); this.bb.mesh.skeleton.dispose(); }
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();

/**
 * Bends a forearm at the wrist: the hand keeps its pose from the file (holding what it holds) and the elbow swings to
 * lie along `dir` from the wrist (the mesh's own axes). Set from the rest pose every time.
 */
export function dobrar(bb: BBMesh, ante: string, mao: string, dir: THREE.Vector3) {
  const a = bb.bones.get(ante), h = bb.bones.get(mao), ra = bb.rest.get(ante), rh = bb.rest.get(mao);
  if (!a || !h || !ra || !rh) return;
  const wrist = _v.copy(rh.p).applyQuaternion(ra.q).add(ra.p), back = _w.copy(ra.p).sub(wrist);
  const len = back.length(); if (len < 1e-6) return;
  const turn = _q2.setFromUnitVectors(back.clone().divideScalar(len), dir.clone().normalize());
  a.quaternion.copy(turn).multiply(ra.q);
  a.position.copy(back.applyQuaternion(turn)).add(wrist);
  h.quaternion.copy(a.quaternion).invert().multiply(ra.q).multiply(rh.q);
}

/** What the nightmare's own body is doing, from the sim: the attack button, a stun, breaking a barricade. */
export type AtaqueFP = 'pronto' | 'carrega' | 'investida' | 'golpe' | 'pausa' | 'atordoado' | 'quebrando';
export function ataqueFP(attack: PesState['attack'], stun: number, breaking: boolean): AtaqueFP {
  if (stun > 0) return 'atordoado';
  if (breaking) return 'quebrando';
  return attack === 'segurando' ? 'carrega' : attack;
}
export interface PesFPInput {
  attack: PesState['attack']; stun: number; breaking: boolean; moving: boolean; running: boolean; visible: boolean;
  /** how fast the view turns (rad/s): the body trails it a little */
  turn?: { yaw: number; pitch: number };
  /** the Zelador's blade down on the floor, stringing the wire */
  lamina?: boolean;
}
const noise = (t: number, seed: number) => smoothNoise(t, seed) * 2 - 1;
const clampTo = (v: number, a: number) => Math.max(-a, Math.min(a, v));
const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** The swing of the view behind the body: the lag of a turn, the bob of the steps. Shared by the nightmares. */
class Balanco {
  lagY: Spring = { x: 0, v: 0 }; lagX: Spring = { x: 0, v: 0 }; bobT = 0; run = 0;
  step(dt: number, i: PesFPInput) {
    const t = i.turn ?? { yaw: 0, pitch: 0 };
    springTo(this.lagY, clampTo(-t.yaw * 0.04, 0.15), dt, 60, 0.55); springTo(this.lagX, clampTo(-t.pitch * 0.04, 0.1), dt, 60, 0.55);
    if (i.moving) this.bobT += dt * (i.running ? 10 : 6.5);
    this.run += ((i.running ? 1 : 0) - this.run) * Math.min(1, dt * 5);
  }
  get bob() { return Math.sin(this.bobT); }
}

/**
 * O Carniceiro from inside: the two people grown into his sides, at the lower corners of the view, their ten arms
 * reaching ahead and writhing. A blow throws all their hands forward, clawing in toward the middle.
 */
export class CarniceiroFP {
  readonly group = new THREE.Group();
  private escala = new THREE.Group();
  private lados: { p: Peca; s: number; base: THREE.Vector3 }[] = [];
  private mat: THREE.MeshStandardMaterial;
  private bal = new Balanco();
  private st: AtaqueFP = 'pronto'; private stT = 0; private t = 0;
  /** the pose, sprung: arms raised ahead, elbows, fingers closed, hands in toward the middle, bodies pushed out */
  private sp = { ergue: { x: 1.25, v: 0 }, cotovelo: { x: 0.35, v: 0 }, garra: { x: 0.4, v: 0 }, fecha: { x: 0, v: 0 }, avanco: { x: 0, v: 0 }, treme: { x: 0, v: 0 } };

  constructor(m: BBModel = carniceiroModelo()) {
    const t = carniceiroTexturas(m);
    this.mat = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.glow, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.9, metalness: 0 });   // this close the glow of the full body would burn white
    for (const [lado, s] of [['esq', 1], ['dir', -1]] as const) {
      const p = new Peca(recorte(m, [`tronco_${lado}`]), this.mat, [5 * s, 21, 0]);
      // at the lower corners, ahead of the eye (the real bodies sit lower and beside it: these are moved to be seen)
      const base = new THREE.Vector3(0.48 * s, -0.7, -0.3);
      p.group.position.copy(base); p.group.rotation.set(0.25, 0.55 * s, 0.22 * s);
      this.escala.add(p.group); this.lados.push({ p, s, base });
    }
    this.escala.scale.setScalar(FP_ESCALA);
    this.group.add(this.escala);
    this.group.traverse((o) => { o.renderOrder = 2; });
  }
  *bones() { for (const l of this.lados) yield* l.p.bb.bones.keys(); }
  /** the farthest hand ahead of the eye (−z, in the view's metres): how far the arms reach */
  alcance(): number {
    this.group.updateMatrixWorld(true); let z = Infinity;
    for (const l of this.lados) for (let i = 1; i <= 5; i++) { const b = l.p.bb.bones.get(`mao_${l.s > 0 ? 'esq' : 'dir'}_${i}`); if (b) z = Math.min(z, b.getWorldPosition(_v).z); }
    return z;
  }
  /** a blow that landed: the hands shake in the body they caught */
  acertou() { this.sp.treme.v += 6; }

  update(dt: number, i: PesFPInput) {
    this.group.visible = i.visible;
    const st = ataqueFP(i.attack, i.stun, i.breaking);
    if (st !== this.st) { this.st = st; this.stT = 0; } else this.stT += dt;
    this.t += dt; this.bal.step(dt, i);
    // the pose each state asks for; the blow is timed, the rest sprung
    let ergue = 1.25, cotovelo = 0.35, garra = 0.45, fecha = 0, avanco = 0, k = 90;
    switch (st) {
      case 'carrega': ergue = 1.9; cotovelo = 1.2; garra = -0.3; fecha = -0.25; avanco = -0.08; k = 160; break;   // drawn back, fingers spread
      case 'investida': ergue = 1.45; cotovelo = 0.05; garra = -0.4; fecha = -0.1; avanco = 0.28; k = 200; break;   // thrown out, clawing open
      case 'golpe': { const f = ease(this.stT / 0.14); ergue = 2.1 - 0.85 * f; cotovelo = 0.9 * (1 - f); garra = -0.3 + 1.5 * f; fecha = 0.55 * f; avanco = 0.45 * f; k = 420; break; }
      case 'pausa': ergue = 0.8; cotovelo = 0.5; garra = 0.9; fecha = 0.2; avanco = 0.05; k = 30; break;   // the arms fall, spent
      case 'atordoado': ergue = 2.6; cotovelo = 1.5; garra = 0.1; fecha = 0.5; avanco = -0.12; k = 120; break;   // thrown up over the face
      case 'quebrando': { const b = Math.abs(Math.sin(this.stT * 9)); ergue = 1.1 + 1.1 * b; cotovelo = 0.6 * b; garra = 1.2; fecha = 0.15; avanco = 0.2 * (1 - b); k = 400; break; }
    }
    const s = this.sp;
    springTo(s.ergue, ergue, dt, k, 0.7); springTo(s.cotovelo, cotovelo, dt, k, 0.7); springTo(s.garra, garra, dt, k, 0.7);
    springTo(s.fecha, fecha, dt, k, 0.7); springTo(s.avanco, avanco, dt, k, 0.7); springTo(s.treme, 0, dt, 200, 0.2);
    const bal = this.bal, bob = i.moving ? bal.bob : 0, shake = s.treme.x * 0.15 + (st === 'atordoado' ? 0.1 : 0);
    for (const { p, s: side, base } of this.lados) {
      const L = side > 0 ? 'esq' : 'dir';
      // the bodies heave with the steps and push forward with the blow
      p.group.position.set(base.x + bal.lagY.x * 0.6 + bob * 0.02 * side, base.y + Math.abs(bob) * 0.04 - bal.run * 0.05 + bal.lagX.x * 0.5, base.z - s.avanco.x);
      p.girar(`peito_${L}`, -0.1 + s.avanco.x * 0.4, 0, 0);
      for (let a = 1; a <= 5; a++) {
        const n = (seed: number) => noise(this.t * (1.3 + a * 0.17) + a * 7.1 + side * 3, seed);
        const spread = (a - 3) * 0.16 * side + (a === 4 ? 0.1 : a === 5 ? -0.1 : 0) * side;
        const er = s.ergue.x + (a - 3) * 0.07 + n(1) * 0.12 + shake * n(9), co = s.cotovelo.x + n(2) * 0.15;
        p.girar(`ombro_${L}_${a}`, er, -s.fecha.x * side + n(3) * 0.08, spread + n(4) * 0.06);
        p.girar(`cotovelo_${L}_${a}`, co, 0, 0);
        p.girar(`mao_${L}_${a}`, -0.25 + n(5) * 0.2, 0, 0);
        for (let d = 1; d <= 4; d++) for (let f = 1; f <= 3; f++) p.girar(`dedo_${L}_${a}_${d}_${f}`, -(s.garra.x * (0.45 + f * 0.12) + n(10 + d) * 0.15), 0, 0);
        for (let f = 1; f <= 2; f++) p.girar(`polegar_${L}_${a}_${f}`, -s.garra.x * 0.4, 0, -0.3 * side * s.garra.x);
      }
    }
  }
  dispose() { for (const l of this.lados) l.p.dispose(); this.mat.dispose(); }
}

/**
 * O Zelador from inside: his gloved right hand on the great blade, its point down ahead (on the floor while he drags
 * it), the other hand open at the left. A blow sweeps the blade across the view from right to left.
 */
/** the Zelador's blade, at rest: how far its point is lowered (rad, + down) */
export const ZEL_FP = { pitch: -0.45 };
export class ZeladorFP {
  readonly group = new THREE.Group();
  private escala = new THREE.Group();
  private direita: Peca; private esquerda: Peca; private mat: THREE.MeshLambertMaterial;
  private bal = new Balanco();
  private st: AtaqueFP = 'pronto'; private stT = 0; private t = 0;
  private sp = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, roll: { x: 0, v: 0 }, avanco: { x: 0, v: 0 }, treme: { x: 0, v: 0 } };
  private eixo: THREE.Quaternion;

  constructor(m: BBModel = zeladorModelo()) {
    this.mat = new THREE.MeshLambertMaterial({ map: zeladorTextura(m), emissive: 0x0a0807 });
    // the blade, gripped where the file puts it in his glove; it points back (+z) there: turned, it points ahead
    this.direita = new Peca(recorte(m, ['antebraco_dir']), this.mat, [-6.3, 12.4, 0]);
    this.esquerda = new Peca(recorte(m, ['antebraco_esq']), this.mat, [6.3, 12.4, 0]);
    this.eixo = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
    this.esquerda.group.position.set(-0.42, -0.42, -0.42); this.esquerda.group.rotation.set(-0.5, 0.2, 0.4);
    dobrar(this.esquerda.bb, 'antebraco_esq', 'mao_esq', new THREE.Vector3(-0.3, -0.6, 1).applyQuaternion(this.esquerda.group.quaternion.clone().invert()));
    this.escala.add(this.direita.group, this.esquerda.group);
    this.escala.scale.setScalar(FP_ESCALA);
    this.group.add(this.escala);
    this.group.traverse((o) => { o.renderOrder = 2; });
  }
  *bones() { yield* this.direita.bb.bones.keys(); yield* this.esquerda.bb.bones.keys(); }
  /** the blade's point (the view's metres) */
  ponta(): THREE.Vector3 { this.group.updateMatrixWorld(true); const b = this.direita.bb.bones.get('espada_ponta'); return b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(); }
  acertou() { this.sp.treme.v += 5; }

  update(dt: number, i: PesFPInput) {
    this.group.visible = i.visible;
    const st = ataqueFP(i.attack, i.stun, i.breaking);
    if (st !== this.st) { this.st = st; this.stT = 0; } else this.stT += dt;
    this.t += dt; this.bal.step(dt, i);
    // yaw: + to the right; pitch: + the point down; roll: the edge turned
    let yaw = 0, pitch = i.lamina ? 0.55 : 0.32, roll = 0, avanco = 0, k = 80;
    switch (st) {
      case 'carrega': yaw = 0.95; pitch = -0.35; roll = -0.5; avanco = -0.1; k = 140; break;   // raised and drawn to the right
      case 'investida': yaw = 0.7; pitch = -0.2; roll = -0.4; avanco = 0.12; k = 160; break;
      case 'golpe': { const f = ease(this.stT / 0.2); yaw = 0.95 - 1.9 * f; pitch = -0.3 + 0.75 * f; roll = -0.5 + 1.1 * f; avanco = 0.25 * Math.sin(Math.PI * f); k = 600; break; }
      case 'pausa': yaw = -0.6; pitch = 0.7; roll = 0.5; k = 25; break;   // the blade swung through, low at the left, brought back slowly
      case 'atordoado': yaw = 0.2; pitch = -0.6; roll = 0.2; avanco = -0.15; k = 110; break;
      case 'quebrando': { const b = Math.abs(Math.sin(this.stT * 7)); yaw = 0.15; pitch = -0.4 + 1.1 * b; avanco = 0.1 * b; k = 400; break; }
    }
    const s = this.sp;
    springTo(s.yaw, yaw, dt, k, 0.75); springTo(s.pitch, pitch, dt, k, 0.75); springTo(s.roll, roll, dt, k, 0.75); springTo(s.avanco, avanco, dt, k, 0.75); springTo(s.treme, 0, dt, 220, 0.2);
    const bal = this.bal, bob = i.moving ? bal.bob : 0, tr = s.treme.x * 0.05 * noise(this.t * 30, 3) + (st === 'atordoado' ? 0.03 * noise(this.t * 20, 4) : 0);
    // the right hand low at the right, the blade's grip in it; the turn of the whole hand swings the blade
    const g = this.direita.group;
    g.position.set(0.36 + bal.lagY.x * 0.6 + bob * 0.015, -0.43 + Math.abs(bob) * 0.03 - bal.run * 0.04 + bal.lagX.x * 0.5 + tr, -0.5 - s.avanco.x);
    g.quaternion.setFromEuler(_e.set(-s.pitch.x - ZEL_FP.pitch, -s.yaw.x + 0.25 + tr, s.roll.x, 'YXZ')).multiply(this.eixo);
    dobrar(this.direita.bb, 'antebraco_dir', 'mao_dir', _d.set(0.45 + s.yaw.x * 0.3, -0.55, 0.7).applyQuaternion(_q.copy(g.quaternion).invert()));
    const l = this.esquerda.group;
    l.position.set(-0.4 + bal.lagY.x * 0.5 - bob * 0.015, -0.34 + Math.abs(bob) * 0.03 - bal.run * 0.05 + bal.lagX.x * 0.4, -0.42 - s.avanco.x * 0.5 + (st === 'golpe' ? 0.08 : 0));
  }
  dispose() { this.direita.dispose(); this.esquerda.dispose(); this.mat.dispose(); }
}
