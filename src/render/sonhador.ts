import * as THREE from 'three';
import { springTo, smoothNoise, wrapAngle, type Spring } from './anim';
import rawDenis from '../assets/modelos/denis.bbmodel?raw';
import rawBianca from '../assets/modelos/bianca.bbmodel?raw';
import rawEmy from '../assets/modelos/emy.bbmodel?raw';
import rawDouglas from '../assets/modelos/douglas.bbmodel?raw';
import { lerBB, buildBB, bbTexture, type BBModel, type BBMesh } from './bbmodel';
import type { SonKind } from '../sim/sonhadores';

/**
 * The dreamers as the others see them: Denis, Bianca, Emy and Douglas, each a Blockbench model
 * (src/assets/modelos/<nome>.bbmodel, made by scripts/modelos/sonhadores.mjs) with the same skeleton and a shotgun in
 * the right hand. The game finds the bones below by name and turns them every frame.
 */
export const SON_OSSOS: string[] = ['quadril', 'tronco', 'peito', 'cabeca', 'arma',
  ...['esq', 'dir'].flatMap((s) => [`braco_${s}`, `antebraco_${s}`, `mao_${s}`, `perna_${s}`, `canela_${s}`, `pe_${s}`])];
const RAW: Record<SonKind, string> = { denis: rawDenis, bianca: rawBianca, emy: rawEmy, douglas: rawDouglas };

/** what a dreamer is doing, as the view shows it */
export type SAnim = 'parado' | 'andando' | 'correndo' | 'agachado' | 'andandoAgachado' | 'saltando'
  /** searching, healing, putting a key in: hands forward, working */
  | 'mexendo'
  /** held by A Mão or caught in a locker: struggling */
  | 'preso'
  /** just killed: on their knees, head thrown back, the gun dropping (then they fall: 'caido') */
  | 'morrendo'
  /** dead: lying on their back on the floor */
  | 'caido';
export interface SonhadorLike { x: number; y: number; z: number; /** facing: 0 looks along +z (a body's yaw in the sim looks along −z: pass yaw + π) */ yaw: number; anim: SAnim;
  /** badly hurt (FERIDO_HP or less): hunched, a hand pressed to the wound, limping */
  ferido?: boolean }
/** a dreamer this hurt or worse limps: at most this much life (of SON_HP) */
export const FERIDO_HP = 2;
/** how long a killed dreamer stays on their knees before falling back (s) */
export const MORRENDO_SECS = 0.55;
/** The animation for a dreamer killed `since` seconds ago: the knees first, then the fall. */
export const animMorte = (since: number): SAnim => (since < MORRENDO_SECS ? 'morrendo' : 'caido');

/** The animation for a dreamer's state (the match's snap): dead, held, vaulting, busy, then how they move. */
export function sonAnim(son: { life: string; hide: unknown; caught: boolean; held: number; action: unknown } | undefined,
  b: { moving: boolean; running: boolean; sneaking: boolean; vault: unknown }): SAnim {
  if (son && son.life !== 'vivo') return 'caido';
  if (son && (son.caught || son.held > 0)) return 'preso';
  if (b.vault) return 'saltando';
  if (son?.action) return 'mexendo';
  if (b.sneaking) return b.moving ? 'andandoAgachado' : 'agachado';
  if (b.moving) return b.running ? 'correndo' : 'andando';
  return 'parado';
}

/**
 * A pose. Angles in radians; limbs: + swings forward; trunk and head: + bends forward. `gun` is the shotgun's pitch in
 * the world (0 level, + muzzle down; at rest it points up and across the chest); `reach` (0..1) sends the left hand to its fore-end; `tuck` folds the legs up
 * (a vault); `flat` (0..1) lays the body on its back; `fight` how hard they struggle.
 */
export interface SPose { /** the gun turned across the body, toward the left hand */ cross: number; lean: number; head: number; armR: number; outR: number; elbowR: number; armL: number; inL: number; elbowL: number; gun: number; reach: number; crouch: number; tuck: number; flat: number; fight: number }
const P = (o: Partial<SPose>): SPose => ({ cross: 0.8, lean: 0.04, head: 0, armR: 0.15, outR: -0.5, elbowR: 0.5, armL: 0.75, inL: 0.35, elbowL: 0.9, gun: -0.5, reach: 1, crouch: 0, tuck: 0, flat: 0, fight: 0, ...o });
export const SPOSES: Record<SAnim, SPose> = {
  parado: P({}),
  andando: P({ lean: 0.08 }),
  correndo: P({ lean: 0.3, head: -0.1, armR: 0.2, elbowR: 0.6, gun: -0.3 }),
  agachado: P({ lean: 0.35, head: -0.2, crouch: 0.36, gun: -0.2 }),
  andandoAgachado: P({ lean: 0.4, head: -0.25, crouch: 0.33, gun: -0.2 }),
  saltando: P({ lean: 0.45, head: -0.2, armR: 0.6, elbowR: 0.7, armL: 1.3, inL: 0.1, elbowL: 0.3, reach: 0, gun: 0.6, crouch: 0.15, tuck: 1 }),
  // the gun lowered, both hands busy in front
  mexendo: P({ lean: 0.35, head: 0.3, armR: 0.15, elbowR: 0.4, gun: 1.2, armL: 1.15, inL: 0.25, elbowL: 0.7, reach: 0, crouch: 0.12 }),
  preso: P({ lean: -0.2, head: -0.3, armR: 0.9, outR: 0.4, elbowR: 0.5, armL: 1.4, inL: -0.3, elbowL: 0.5, reach: 0, gun: 1.3, fight: 1 }),
  morrendo: P({ lean: -0.35, head: -0.7, armR: -0.1, outR: 0.6, elbowR: 0.1, armL: 0.0, inL: -0.6, elbowL: 0.2, reach: 0, gun: 1.5, crouch: 0.42 }),
  caido: P({ lean: 0, head: -0.1, armR: 0.1, outR: 0.5, elbowR: 0.2, armL: 0.1, inL: -0.5, elbowL: 0.3, reach: 0, gun: 1.4, flat: 1 }),
};
const SSPRING: Partial<Record<SAnim, [number, number]>> = { saltando: [180, 0.8], preso: [140, 0.6], morrendo: [160, 0.7], caido: [45, 0.8] };
/** hurt: what changes in a standing pose (added), the left hand off the gun and on the wound */
const FERIDO: Partial<SPose> = { lean: 0.3, head: 0.2, crouch: 0.08, armL: 0.55, inL: 0.75, elbowL: 1.7, reach: -1 };
/** the poses a hurt dreamer keeps as they are (busy hands, held, in the air, down) */
const SEM_FERIDA = new Set<SAnim>(['mexendo', 'preso', 'saltando', 'morrendo', 'caido']);
const KEYS = Object.keys(SPOSES.parado) as (keyof SPose)[];
/** metres per full step cycle, walking and running */
const STRIDE = 1.35, STRIDE_RUN = 2.3;
/** how high the hips are when lying (m): the depth of the body; and how far the hips are from the feet */
const LIE_Y = 0.12, LIE_HIPS = 0.9;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const MODELS = new Map<SonKind, BBModel>(), TEXS = new Map<SonKind, THREE.Texture>();
/** the dreamer's model and texture, read once and shared (the first-person arms use them too) */
export const sonModelo = (quem: SonKind): BBModel => model(quem);
export function sonTextura(quem: SonKind, m: BBModel = model(quem)): THREE.Texture {
  let tex = TEXS.get(quem);
  if (!tex) { tex = typeof document === 'undefined' || !m.textures[0]?.source ? new THREE.Texture() : bbTexture(m.textures[0].source); TEXS.set(quem, tex); }
  return tex;
}
function model(quem: SonKind): BBModel {
  let m = MODELS.get(quem);
  if (!m) {
    const lido = lerBB(RAW[quem]); m = lido.model; MODELS.set(quem, m);
    // a file the game cannot read must not take the match down with it: the dreamer is then invisible
    if (lido.erro) { console.error(`${lido.erro} — ${quem}.bbmodel não foi lido; ${quem} fica invisível até o arquivo ser corrigido`); return m; }
    const have = new Set(m.bones.map((b) => b.name)), missing = SON_OSSOS.filter((n) => !have.has(n));
    if (missing.length) console.error(`modelo: faltam os ossos ${missing.join(', ')} em ${quem}.bbmodel (foram renomeados ou apagados no Blockbench?)`);
    const turned = m.bones.filter((b) => SON_OSSOS.includes(b.name) && b.rotation.some((r) => Math.abs(r) > 1e-3)).map((b) => b.name);
    if (turned.length) console.error(`modelo: os grupos ${turned.join(', ')} de ${quem}.bbmodel estão girados; o jogo espera esses grupos sem rotação (gire os cubos dentro deles)`);
  }
  return m;
}
const _e = new THREE.Euler(0, 0, 0, 'ZYX'), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _g = new THREE.Vector3(), _a = new THREE.Vector3(), _pq = new THREE.Quaternion(), _nq = new THREE.Quaternion();

/** One dreamer: the model as a single skinned mesh, posed by turning its bones. */
export class SonhadorView {
  readonly group = new THREE.Group();
  /** between the group and the model: tips the body over onto its back */
  private lay = new THREE.Group();
  private bb: BBMesh; private material: THREE.MeshLambertMaterial;
  private sp = {} as Record<keyof SPose, Spring>;
  private yaw: Spring | null = null; private walk: Spring = { x: 0, v: 0 };
  private phase = 0; private lx = NaN; private lz = NaN; private t = 0;
  private hurt: Spring = { x: 0, v: 0 };
  /** seconds since the last blow (the red flash), and which way it threw them (+1 to their right) */
  private hitT = Infinity; private hitSide = 1;

  /** `from`: another model in place of the game's file (tests) */
  constructor(readonly quem: SonKind, from?: BBModel) {
    const m = from ?? model(quem);
    const tex = sonTextura(quem, m);
    this.material = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x0b0a09 });
    this.bb = buildBB(m, this.material);
    // Blockbench's front is −z and the game's is +z
    const front = new THREE.Group(); front.rotation.y = Math.PI; front.add(this.bb.mesh); this.lay.add(front); this.group.add(this.lay);
    for (const k of KEYS) this.sp[k] = { x: SPOSES.parado[k], v: 0 };
  }
  /** Turns a bone from its rest pose: x, y, z in the model's own frame (front −z), so + x swings a hanging limb forward. */
  private turn(name: string, x: number, y = 0, z = 0) {
    const b = this.bb.bones.get(name), r = this.bb.rest.get(name); if (!b || !r) return;
    b.quaternion.copy(r.q).multiply(_q.setFromEuler(_e.set(x, y, z, 'ZYX')));
  }
  /** Swings `bone` (by `w`, 0..1) so that the line from it to its descendant `end` passes through `at` (world). */
  private aim(bone: string, end: string, at: THREE.Vector3, w: number) {
    const b = this.bb.bones.get(bone), e = this.bb.bones.get(end); if (!b || !e || !b.parent || !(w > 1e-3)) return;
    this.group.updateMatrixWorld(true);
    const o = _v.setFromMatrixPosition(b.matrixWorld), cur = _w.setFromMatrixPosition(e.matrixWorld).sub(o), des = _a.copy(at).sub(o);
    if (cur.lengthSq() < 1e-6 || des.lengthSq() < 1e-6) return;
    _q.setFromUnitVectors(cur.normalize(), des.normalize()); b.parent.getWorldQuaternion(_pq);
    _nq.copy(_pq).invert().multiply(_q).multiply(_pq).multiply(b.quaternion);
    b.quaternion.slerp(_nq, Math.min(1, w));
  }
  /** World position of a bone (the origin when the model lacks it). */
  bonePos(name: string, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bb.bones.get(name); if (!b) return out.set(0, 0, 0);
    this.group.updateMatrixWorld(true); return out.setFromMatrixPosition(b.matrixWorld);
  }

  /**
   * A blow landed: the body is thrown back and twisted, the head snaps, the arms fly up a little, and the skin flashes
   * red for a moment. `side`: which way it turns them (+1 to their right).
   */
  golpe(side = Math.random() < 0.5 ? -1 : 1) {
    const sp = this.sp; this.hitT = 0; this.hitSide = side;
    sp.lean.v -= 9; sp.head.v -= 14; sp.crouch.v += 2.2; sp.armR.v += 7; sp.armL.v += 5; sp.gun.v += 6; sp.reach.v -= 8;
  }
  update(dt: number, s: SonhadorLike) {
    if (dt <= 0) return;
    this.t += dt;
    const fresh = Number.isNaN(this.lx), moved = fresh ? 0 : Math.hypot(s.x - this.lx, s.z - this.lz);
    this.lx = s.x; this.lz = s.z;
    if (!this.yaw) this.yaw = { x: s.yaw, v: 0 };
    springTo(this.yaw, this.yaw.x + wrapAngle(s.yaw - this.yaw.x), dt, 120, 1);
    const run = s.anim === 'correndo', still = s.anim === 'caido' || s.anim === 'saltando' || s.anim === 'preso';
    springTo(this.walk, still ? 0 : clamp((moved / dt) / (run ? 4.6 : 2.2), 0, 1), dt, 60, 1);
    this.phase += moved / (run ? STRIDE_RUN : STRIDE);
    springTo(this.hurt, s.ferido && !SEM_FERIDA.has(s.anim) ? 1 : 0, dt, 30, 1);
    const h = clamp(this.hurt.x, 0, 1), base = SPOSES[s.anim], [k, zeta] = SSPRING[s.anim] ?? [90, 0.85], sp = this.sp;
    const tgt = h > 1e-3 ? { ...base } : base;
    if (h > 1e-3) for (const key of Object.keys(FERIDO) as (keyof SPose)[]) tgt[key] = key === 'reach' ? base.reach * (1 - h) : base[key] + FERIDO[key]! * h;
    for (const key of KEYS) springTo(sp[key], tgt[key], dt, k, zeta);
    if (fresh) for (const key of KEYS) { sp[key].x = tgt[key]; sp[key].v = 0; }

    const w = this.walk.x, ph = this.phase * Math.PI * 2, t = this.t, n = (i: number) => smoothNoise(t * 0.6 + i * 13.1, 5 + i) * 0.03;
    // the blow: a twist that dies away, and the flash
    this.hitT += dt;
    const jolt = this.hitT < 0.5 ? Math.exp(-this.hitT * 9) * Math.sin(Math.min(1, this.hitT / 0.05) * Math.PI / 2) * this.hitSide : 0;
    this.material.emissive.setRGB(0.043 + 0.5 * Math.max(0, 1 - this.hitT / 0.18), 0.04, 0.035);
    // hurt: a heavier breath, a limp on the right leg (a dip and a lurch each time it takes the weight)
    const limp = h * w * Math.max(0, Math.sin(ph));
    const breath = Math.sin(t * (1.6 + w * 2 + h * 2.5)) * 0.02 * (1 + h * 1.5), fight = sp.fight.x, kick = (i: number) => fight * Math.sin(t * 13 + i * 2.1) * 0.5;
    this.group.position.set(s.x, s.y, s.z); this.group.rotation.y = this.yaw.x;
    // on their back: the body turned up, the hips where they fell, the back on the floor
    const flat = clamp(sp.flat.x, 0, 1);
    this.lay.rotation.x = -flat * Math.PI / 2; this.lay.position.set(0, flat * LIE_Y, flat * LIE_HIPS);
    const root = this.bb.bones.get('quadril'), rootRest = this.bb.rest.get('quadril');
    const bounce = w * (run ? 0.06 : 0.03) * (1 + Math.cos(2 * ph)) / 2;
    if (root && rootRest) root.position.set(rootRest.p.x, rootRest.p.y - sp.crouch.x * (rootRest.p.y / 0.91) - bounce - limp * 0.07 + sp.tuck.x * 0.1, rootRest.p.z);
    const lean = sp.lean.x + breath + n(1) + w * (run ? 0.05 : 0.02);
    this.turn('quadril', 0, 0, w * 0.05 * Math.sin(ph) + kick(7) * 0.2 + limp * 0.12);
    this.turn('tronco', -lean * 0.6, w * 0.1 * Math.sin(ph) + kick(1) * 0.3 + jolt * 0.55, jolt * 0.25 - limp * 0.08);
    this.turn('peito', -lean * 0.4 - breath, -w * 0.08 * Math.sin(ph), kick(2) * 0.2);
    this.turn('cabeca', -sp.head.x + n(2) * 2 + kick(3) * 0.3, n(3) * 3 + w * 0.05 * Math.sin(ph), n(4) * 2);
    // the gun: the right hand on its grip, the left on its fore-end; levelled as the pose says
    const armR = sp.armR.x + kick(4), elbowR = sp.elbowR.x;
    this.turn('braco_dir', armR, 0, -sp.outR.x); this.turn('antebraco_dir', elbowR, 0, 0); this.turn('mao_dir', 0, 0, 0);
    this.turn('arma', -sp.gun.x - armR - elbowR + lean, -sp.cross.x, 0);
    this.turn('braco_esq', sp.armL.x + kick(5), 0, sp.inL.x); this.turn('antebraco_esq', sp.elbowL.x, 0, 0); this.turn('mao_esq', 0.2, 0, 0);
    const grip = this.bb.bones.get('arma_apoio');
    if (grip && sp.reach.x > 0.01) {
      // a little IK: the upper arm, then the forearm, swung toward the fore-end, a few times over
      this.group.updateMatrixWorld(true); const at = _g.setFromMatrixPosition(grip.matrixWorld), wr = clamp(sp.reach.x, 0, 1);
      for (let i = 0; i < 3; i++) { this.aim('braco_esq', 'mao_esq', at, wr); this.aim('antebraco_esq', 'mao_esq', at, wr); }
    }
    // legs: thigh forward and back, the knee folding as the leg comes through; crouched, bent; vaulting, tucked up
    const stride = (run ? 0.75 : 0.5) * (1 - 0.35 * h);
    for (const [side, off] of [['esq', Math.PI], ['dir', 0]] as const) {
      const a = ph + off, thigh = w * stride * Math.sin(a) + sp.tuck.x * (side === 'esq' ? 1.3 : 0.6) + kick(side === 'esq' ? 8 : 9), knee = w * (0.15 + (run ? 1.3 : 0.85) * Math.max(0, Math.sin(a + 2.2))) + sp.tuck.x * 1.6;
      const c = sp.crouch.x * 2.3;
      this.turn(`perna_${side}`, (side === 'dir' ? thigh * (1 - 0.45 * h) : thigh) + c, 0, flat * (side === 'esq' ? 0.12 : -0.12)); this.turn(`canela_${side}`, -knee - c * 2, 0, 0); this.turn(`pe_${side}`, knee - thigh + c, 0, 0);
    }
  }
  dispose() { this.bb.mesh.geometry.dispose(); this.bb.mesh.skeleton.dispose(); this.material.dispose(); }
}
