import * as THREE from 'three';
import { springTo, smoothNoise, wrapAngle, type Spring } from './anim';
import raw from '../assets/modelos/zelador.bbmodel?raw';
import { lerBB, buildBB, bbTexture, type BBModel, type BBMesh } from './bbmodel';
import type { SnapPlayer } from '../sim/match';
import { BURST_GAP } from '../sim/zelador';

/**
 * O Zelador: a tall heavy man in a torn janitor's coverall, his head tied in an old cloth with a blood stain for each
 * eye, dragging a great blade (the body is a Blockbench model: zelador.bbmodel). The game finds the bones below by
 * name and turns them every frame; the model may have more bones and cubes.
 */
export const ZEL_OSSOS: string[] = ['quadril', 'tronco', 'peito', 'cabeca', 'espada', 'espada_ponta',
  ...['esq', 'dir'].flatMap((s) => [`braco_${s}`, `antebraco_${s}`, `mao_${s}`, `perna_${s}`, `canela_${s}`, `pe_${s}`])];
/** the bones the game turns from a rest it assumes unrotated (the blade may be tilted in the file: its tilt is read) */
const RETOS = ZEL_OSSOS.filter((n) => !n.startsWith('espada'));

/** what he is doing, as the view shows it */
export type ZAnim = 'parado' | 'andando' | 'arrastando' | 'preparando' | 'investida' | 'golpe' | 'pausa' | 'rajada' | 'atordoado' | 'quebrando' | 'abrindo' | 'matando'
  /** his kill, offline (zeladorMorte.ts): the free arm drawn back, the punch, the blade levelled, driven in, and raised with the dreamer on it */
  | 'mataRecua' | 'mataSoco' | 'mataArma' | 'mataFinca' | 'mataErgue';
/** seconds the burst's stab shows after the charge is spent */
export const BURST_SHOW = 0.6;
/** The Zelador's animation for a nightmare's state: the capture and the locker first, then stunned and breaking, the burst just fired, the attack, the blade down, walking. */
export function zelAnim(pes: SnapPlayer['pes'] | undefined, moving: boolean): ZAnim {
  switch (pes?.power?.mode) { case 'matando': return 'matando'; case 'abrindo': return 'abrindo'; }
  if (pes?.stun) return 'atordoado';
  if (pes?.breaking) return 'quebrando';
  if (pes?.wire && pes.wire.gap > BURST_GAP - BURST_SHOW) return 'rajada';
  switch (pes?.attack) { case 'segurando': return 'preparando'; case 'investida': return 'investida'; case 'golpe': return 'golpe'; case 'pausa': return 'pausa'; }
  if (pes?.wire?.down) return 'arrastando';
  return moving ? 'andando' : 'parado';
}

/** The same for the Zelador the game plays offline (monster.ts): his state, the blow's two halves, the burst's stab. */
export function zelAnimAI(m: { state: string; t: number; burstT: number; path: unknown[]; wire: { down: boolean } | null }): ZAnim {
  if (m.state === 'stunned') return 'atordoado';
  if (m.state === 'breaking') return 'quebrando';
  if (m.burstT > 0) return 'rajada';
  if (m.state === 'windup') return m.t < 0.28 ? 'preparando' : 'golpe';
  if (m.state === 'recover') return 'pausa';
  if (m.state === 'wait' || !m.path.length) return 'parado';
  return m.wire?.down ? 'arrastando' : 'andando';
}

/**
 * A pose. Angles in radians. Limbs: + swings forward. Trunk and head: + bends forward. `blade` is where the blade
 * points, as a pitch in the world: 0 straight back, + down (π/2 straight down), − up, and past −π/2 it comes over the
 * top to the front (−π straight ahead, −π − x forward and down). `drag` (0..1) instead rests its point on the floor behind him.
 */
export interface ZPose { lean: number; twist: number; head: number; armR: number; outR: number; elbowR: number; blade: number; drag: number; armL: number; elbowL: number; crouch: number;
  /** his kill (0..1): the left fist is sent at the dreamer's face, the blade is run through their chest (`ZeladorLike.alvo`) */
  punch: number; stab: number }
const Z = (o: Partial<ZPose>): ZPose => ({ lean: 0.08, twist: 0, head: 0.05, armR: -0.12, outR: 0.1, elbowR: 0.12, blade: 0.4, drag: 1, armL: 0, elbowL: 0.15, crouch: 0, punch: 0, stab: 0, ...o });
export const ZPOSES: Record<ZAnim, ZPose> = {
  mataRecua: Z({ lean: -0.05, twist: 0.45, head: 0.1, armL: -0.9, elbowL: 1.7 }),
  mataSoco: Z({ lean: 0.3, twist: -0.45, head: 0.15, armL: 1.6, elbowL: 0.1, crouch: 0.03, punch: 1 }),
  // the blade raised beside his head, point up, before it comes down into them
  mataArma: Z({ lean: -0.02, twist: -0.3, head: 0.1, armR: 0.5, outR: 0.25, elbowR: 1.5, blade: -Math.PI / 2 - 0.2, drag: 0, armL: 0.4, elbowL: 0.9 }),
  mataFinca: Z({ lean: 0.36, twist: 0.3, head: 0.15, armR: 0.95, outR: 0.02, elbowR: 0.3, blade: -Math.PI - 0.12, drag: 0, armL: 0.3, elbowL: 0.6, crouch: 0.05, stab: 1 }),
  mataErgue: Z({ lean: -0.14, twist: 0.1, head: -0.35, armR: 1.3, outR: 0.02, elbowR: 0.45, blade: -Math.PI + 0.4, drag: 0, armL: 0.5, elbowL: 0.9, stab: 1 }),
  parado: Z({}),
  andando: Z({ lean: 0.12 }),
  // the blade pressed into the floor: bent over it, the arm hauling it along
  arrastando: Z({ lean: 0.38, head: 0.3, armR: -0.5, elbowR: 0.08, armL: 0.45, elbowL: 0.9, crouch: 0.06 }),
  // the blade heaved up over the shoulder
  preparando: Z({ lean: -0.12, twist: -0.35, head: -0.1, armR: 2.6, outR: 0.25, elbowR: 0.6, blade: -1.0, drag: 0, armL: 0.6, elbowL: 0.7 }),
  investida: Z({ lean: 0.3, twist: -0.3, armR: 2.5, outR: 0.25, elbowR: 0.6, blade: -1.1, drag: 0, armL: 0.7, elbowL: 0.6 }),
  // and brought down in front
  golpe: Z({ lean: 0.5, twist: 0.3, head: 0.2, armR: 1.05, outR: 0.05, elbowR: 0.15, blade: -3.75, drag: 0, armL: 0.3, elbowL: 0.5, crouch: 0.08 }),
  pausa: Z({ lean: 0.34, twist: 0.15, head: 0.25, armR: 0.6, elbowR: 0.2, blade: -3.95, drag: 0, armL: 0.1, crouch: 0.05 }),
  // the burst: the blade driven point down into the floor ahead, both hands on it
  rajada: Z({ lean: 0.55, head: 0.35, armR: 0.95, outR: -0.1, elbowR: 0.35, blade: -4.45, drag: 0, armL: 1.0, elbowL: 0.5, crouch: 0.12 }),
  atordoado: Z({ lean: -0.28, head: 0.5, armR: -0.2, armL: -0.2, elbowL: 0.4 }),
  quebrando: Z({ lean: 0.3, twist: 0.2, armR: 1.5, elbowR: 0.4, blade: -3.3, drag: 0, armL: 0.4 }),
  abrindo: Z({ lean: 0.15, armL: 1.35, elbowL: 0.3 }),
  matando: Z({ lean: 0.45, head: 0.3, armR: 1.4, elbowR: 0.3, blade: -3.5, drag: 0, armL: 0.9, elbowL: 0.4 }),
};
/** spring stiffness and damping per animation: the blows are fast and overshoot, the rest is heavy */
const ZSPRING: Partial<Record<ZAnim, [number, number]>> = { golpe: [260, 0.6], rajada: [220, 0.6], preparando: [110, 0.8], investida: [110, 0.8], atordoado: [160, 0.5], matando: [140, 0.6], mataRecua: [130, 0.8], mataSoco: [340, 0.55], mataArma: [90, 0.85], mataFinca: [360, 0.6], mataErgue: [26, 0.85] };
const KEYS = Object.keys(ZPOSES.parado) as (keyof ZPose)[];
/** metres walked per full step cycle (two steps) */
const STRIDE = 1.7;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface ZeladorLike { x: number; y: number; z: number; /** facing: 0 looks along +z */ yaw: number; anim: ZAnim;
  /** his kill: where the dreamer's face and chest are (world), for the punch and the blade */
  alvo?: { rosto: { x: number; y: number; z: number }; peito: { x: number; y: number; z: number } } }

let MODEL: BBModel | null = null, TEX: THREE.Texture | null = null;
function model(): BBModel {
  if (!MODEL) {
    const lido = lerBB(raw); MODEL = lido.model;
    // a file the game cannot read must not take the match down with it: he is then invisible
    if (lido.erro) { console.error(`${lido.erro} — zelador.bbmodel não foi lido; o Zelador fica invisível até o arquivo ser corrigido`); return MODEL; }
    const have = new Set(MODEL.bones.map((b) => b.name)), missing = ZEL_OSSOS.filter((n) => !have.has(n));
    if (missing.length) console.error(`modelo: faltam os ossos ${missing.join(', ')} em zelador.bbmodel (foram renomeados ou apagados no Blockbench?)`);
    const turned = MODEL.bones.filter((b) => RETOS.includes(b.name) && b.rotation.some((r) => Math.abs(r) > 1e-3)).map((b) => b.name);
    if (turned.length) console.error(`modelo: os grupos ${turned.join(', ')} de zelador.bbmodel estão girados; o jogo espera esses grupos sem rotação (gire os cubos dentro deles)`);
  }
  return MODEL;
}
/** the model and its texture, read once and shared (the first-person blade uses them too) */
export const zeladorModelo = (): BBModel => model();
export function zeladorTextura(m: BBModel = model()): THREE.Texture {
  if (!TEX) TEX = typeof document === 'undefined' || !m.textures[0]?.source ? new THREE.Texture() : bbTexture(m.textures[0].source);
  return TEX;
}
const _e = new THREE.Euler(0, 0, 0, 'ZYX'), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _a = new THREE.Vector3(), _pq = new THREE.Quaternion(), _nq = new THREE.Quaternion();

/** One Zelador: the model as a single skinned mesh, posed by turning its bones. */
export class ZeladorView {
  readonly group = new THREE.Group();
  private bb: BBMesh; private material: THREE.MeshLambertMaterial;
  private sp = {} as Record<keyof ZPose, Spring>;
  private yaw: Spring | null = null; private walk: Spring = { x: 0, v: 0 };
  private phase = 0; private lx = NaN; private lz = NaN; private t = 0; private anim: ZAnim | null = null;
  /** the blade: its tilt in the file, its length from the grip to the point, and the bones above it whose forward turns add up */
  private restTilt = 0; private bladeLen = 1.9;
  /** how far below the blade's axis its point sits (rad) */
  private tipOff = 0;

  /** `from`: another model in place of the game's file (tests) */
  constructor(from?: BBModel) {
    const m = from ?? model();
    if (!TEX) TEX = typeof document === 'undefined' || !m.textures[0]?.source ? new THREE.Texture() : bbTexture(m.textures[0].source);
    this.material = new THREE.MeshLambertMaterial({ map: TEX, emissive: 0x0a0807 });
    this.bb = buildBB(m, this.material);
    // Blockbench's front is −z and the game's is +z
    const front = new THREE.Group(); front.rotation.y = Math.PI; front.add(this.bb.mesh); this.group.add(front);
    for (const k of KEYS) this.sp[k] = { x: ZPOSES.parado[k], v: 0 };
    const rest = this.bb.rest.get('espada'), tip = this.bb.rest.get('espada_ponta');
    if (rest) this.restTilt = _e.setFromQuaternion(rest.q, 'ZYX').x;
    if (tip) { this.bladeLen = Math.max(0.3, Math.hypot(tip.p.y, tip.p.z)); this.tipOff = Math.atan2(-tip.p.y, tip.p.z); }
  }
  /** Turns a bone from its rest pose: x, y, z in the model's own frame (front −z), so + x swings a hanging limb forward. */
  private turn(name: string, x: number, y = 0, z = 0) {
    const b = this.bb.bones.get(name), r = this.bb.rest.get(name); if (!b || !r) return;
    b.quaternion.copy(r.q).multiply(_q.setFromEuler(_e.set(x, y, z, 'ZYX')));
  }
  /** Swings `bone` (by `w`, 0..1) so that the line from it to its descendant `end` passes through `at` (world). */
  private aim(bone: string, end: string, at: { x: number; y: number; z: number }, w: number) {
    const b = this.bb.bones.get(bone), e = this.bb.bones.get(end); if (!b || !e || !b.parent || !(w > 1e-3)) return;
    this.group.updateMatrixWorld(true);
    const o = _v.setFromMatrixPosition(b.matrixWorld), cur = _w.setFromMatrixPosition(e.matrixWorld).sub(o), des = _a.set(at.x, at.y, at.z).sub(o);
    if (cur.lengthSq() < 1e-6 || des.lengthSq() < 1e-6) return;
    // the arc in the world, carried into the bone's parent's frame
    _q.setFromUnitVectors(cur.normalize(), des.normalize()); b.parent.getWorldQuaternion(_pq);
    _nq.copy(_pq).invert().multiply(_q).multiply(_pq).multiply(b.quaternion);
    b.quaternion.slerp(_nq, Math.min(1, w));
  }
  /** World position of a bone (the origin when the model lacks it). */
  bonePos(name: string, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bb.bones.get(name); if (!b) return out.set(0, 0, 0);
    this.group.updateMatrixWorld(true); return out.setFromMatrixPosition(b.matrixWorld);
  }

  update(dt: number, m: ZeladorLike) {
    if (dt <= 0) return;
    this.t += dt;
    const fresh = Number.isNaN(this.lx), moved = fresh ? 0 : Math.hypot(m.x - this.lx, m.z - this.lz);
    this.lx = m.x; this.lz = m.z;
    if (!this.yaw) this.yaw = { x: m.yaw, v: 0 };
    springTo(this.yaw, this.yaw.x + wrapAngle(m.yaw - this.yaw.x), dt, 90, 1);
    springTo(this.walk, clamp((moved / dt) / 2.5, 0, 1), dt, 50, 1);
    this.phase += moved / STRIDE;
    if (this.anim !== m.anim) this.anim = m.anim;
    const tgt = ZPOSES[m.anim], [k, zeta] = ZSPRING[m.anim] ?? [70, 0.9], sp = this.sp;
    for (const key of KEYS) springTo(sp[key], tgt[key], dt, k, zeta);
    if (fresh) for (const key of KEYS) { sp[key].x = tgt[key]; sp[key].v = 0; }

    const w = this.walk.x, ph = this.phase * Math.PI * 2, t = this.t, n = (i: number) => smoothNoise(t * 0.5 + i * 13.1, 5 + i) * 0.03;
    const breath = Math.sin(t * 1.4) * 0.025;
    this.group.position.set(m.x, m.y, m.z); this.group.rotation.y = this.yaw.x;
    const root = this.bb.bones.get('quadril'), rootRest = this.bb.rest.get('quadril');
    // a heavy tread: the hips drop at each footfall and roll over the standing leg
    if (root && rootRest) root.position.set(rootRest.p.x + w * 0.03 * Math.sin(ph), rootRest.p.y - sp.crouch.x - w * 0.035 * (1 + Math.cos(2 * ph)) / 2, rootRest.p.z);
    const lean = sp.lean.x + breath + n(1);
    // trunk and head bend forward with a − turn (they stand above their pivots)
    this.turn('quadril', 0, 0, w * 0.04 * Math.sin(ph));
    this.turn('tronco', -lean * 0.6, sp.twist.x * 0.5 + w * 0.08 * Math.sin(ph), -w * 0.03 * Math.sin(ph));
    this.turn('peito', -lean * 0.4 - breath, sp.twist.x * 0.5 - w * 0.06 * Math.sin(ph), 0);
    this.turn('cabeca', -sp.head.x + n(2) * 2, n(3) * 3 + w * 0.05 * Math.sin(ph), 0.06 + n(4) * 2);
    // the left arm swings with the right leg; the right holds the blade
    const swing = w * 0.4 * Math.sin(ph);
    this.turn('braco_esq', sp.armL.x + swing, 0, 0.08); this.turn('antebraco_esq', sp.elbowL.x + w * 0.15, 0, 0); this.turn('mao_esq', 0.1, 0, 0);
    const armR = sp.armR.x - swing * 0.25 * sp.drag.x;
    this.turn('braco_dir', armR, 0, -sp.outR.x); this.turn('antebraco_dir', sp.elbowR.x, 0, 0); this.turn('mao_dir', 0, 0, 0);
    // legs: thigh forward and back, the knee folding as the leg comes through
    for (const [s, off] of [['esq', Math.PI], ['dir', 0]] as const) {
      const a = ph + off, thigh = w * 0.5 * Math.sin(a), knee = w * (0.15 + 0.85 * Math.max(0, Math.sin(a + 2.2)));
      this.turn(`perna_${s}`, thigh + sp.crouch.x * 2.2, 0, 0); this.turn(`canela_${s}`, -knee - sp.crouch.x * 4.4, 0, 0); this.turn(`pe_${s}`, knee - thigh + sp.crouch.x * 2.2, 0, 0);
    }
    // the blade: pointed as the pose says, or (dragging) laid so its point rests on the floor behind him
    const chain = -lean + armR + sp.elbowR.x;   // the forward turns above the blade, summed (the twist is small: left out)
    let pitch = sp.blade.x;
    const d = clamp(sp.drag.x, 0, 1), hand = this.bb.bones.get('espada');
    if (hand) {
      this.group.updateMatrixWorld(true);
      // the steepest the blade can point down from where the hand is now with its point still on the floor
      const reach = clamp((_v.setFromMatrixPosition(hand.matrixWorld).y - m.y - 0.02) / this.bladeLen, -1, 1), rest = Math.asin(reach) - this.tipOff;
      pitch = pitch * (1 - d) + rest * d;
      // never through the floor: a blade pointing lower than that is held at it, behind him or (swung over) in front
      if (Math.sin(pitch + this.tipOff) > reach) pitch = Math.cos(pitch + this.tipOff) < 0 ? -Math.PI - Math.asin(reach) - this.tipOff : rest;
    }
    this.turn('espada', pitch - chain - this.restTilt, 0, 0);
    if (m.alvo) { this.aim('braco_esq', 'mao_esq', m.alvo.rosto, sp.punch.x); this.aim('espada', 'espada_ponta', m.alvo.peito, sp.stab.x); }
  }
  /** Height of the blade's point over his floor (tests, and the sparks). */
  tipHeight(m: { y: number }): number { return this.bonePos('espada_ponta', _w).y - m.y; }
  dispose() { this.bb.mesh.geometry.dispose(); this.bb.mesh.skeleton.dispose(); this.material.dispose(); }
}
