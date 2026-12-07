import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import raw from '../../assets/modelos/carniceiro.bbmodel?raw';
import { parseBB, buildBB, type BBModel, type V3 } from '../bbmodel';
import { Rig } from './rig';
import { poseFor, type Pose } from './choreo';
import { CORPOS, PREFIXOS } from './ossos';

const MODEL = parseBB(JSON.parse(raw));
const seeded = () => { let s = 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const mk = (model: BBModel = MODEL) => { const bb = buildBB(model, new THREE.MeshBasicMaterial()); return { bb, rig: new Rig(bb, seeded()) }; };
const DOWN: V3 = [0, -1, 0], STILL: V3 = [0, 0, 0];
const NEUTRAL: Pose = { ...poseFor('patrol', false), lean: 0, spread: 0, reach: 0, rise: 0, attention: 0, jaw: 0, snaps: 0, tremor: 0, maos: 'caido' };
const run = (rig: Rig, pose: Pose, secs: number, cam: THREE.Vector3 | null = null, extra: Partial<{ cycle: number; accel: V3; down: V3 }> = {}) => {
  for (let t = 0, k = 0; t < secs; t += 1 / 60, k++) rig.update(1 / 60, pose, { camLocal: cam, down: extra.down ?? DOWN, accel: extra.accel ?? STILL, cycle: extra.cycle ?? 0, time: k / 60 });
};
const P = (rig: Rig, n: string) => rig.bonePos(n, new THREE.Vector3());
const finite = (bb: ReturnType<typeof mk>['bb']) => [...bb.bones.values()].every((b) => [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.position.x, b.position.y, b.position.z].every(Number.isFinite));

describe('Rig do Carniceiro', () => {
  it('pose neutra deixa troncos, pescoços e queixos no descanso', () => {
    const { bb, rig } = mk(); run(rig, NEUTRAL, 3);
    for (const c of CORPOS) for (const n of [`tronco_${c}`, `peito_${c}`, `pescoco_${c}`, `cabeca_${c}`, `queixo_${c}`]) expect(bb.bones.get(n)!.quaternion.angleTo(bb.rest.get(n)!.q), n).toBeLessThan(0.02);
    expect(rig.jawOpen.topo).toBeLessThan(0.02);
  });
  it('as mãos da morte ficam encolhidas fora da cena de morte', () => {
    const { bb, rig } = mk(); run(rig, NEUTRAL, 0.2);
    for (let j = 1; j <= 6; j++) expect(bb.bones.get(`morte_${j}`)!.scale.x).toBeLessThan(0.01);
  });
  it('lean inclina o corpo do topo para a frente (−z do modelo)', () => {
    const a = mk(), b = mk(); run(a.rig, NEUTRAL, 2); run(b.rig, { ...NEUTRAL, lean: 0.7 }, 2);
    expect(P(b.rig, 'cabeca_topo').z).toBeLessThan(P(a.rig, 'cabeca_topo').z - 0.3);
    expect(P(b.rig, 'cabeca_topo').y).toBeLessThan(P(a.rig, 'cabeca_topo').y);
  });
  it('spread abre os corpos laterais, cada um para o seu lado; rise sobe tudo', () => {
    const a = mk(), b = mk(), c = mk(); run(a.rig, NEUTRAL, 2); run(b.rig, { ...NEUTRAL, spread: 0.5 }, 2); run(c.rig, { ...NEUTRAL, rise: 0.3 }, 2);
    expect(P(b.rig, 'cabeca_esq').x).toBeGreaterThan(P(a.rig, 'cabeca_esq').x + 0.1);
    expect(P(b.rig, 'cabeca_dir').x).toBeLessThan(P(a.rig, 'cabeca_dir').x - 0.1);
    expect(P(c.rig, 'cabeca_topo').y - P(a.rig, 'cabeca_topo').y).toBeCloseTo(0.3, 1);
  });
  it('os rostos viram para quem olha, cada um com o seu atraso', () => {
    const { bb, rig } = mk(), cam = new THREE.Vector3(3, 1.8, -1.5), look = { ...NEUTRAL, attention: 1 };
    const turned = (c: string) => bb.bones.get(`pescoco_${c}`)!.quaternion.angleTo(bb.rest.get(`pescoco_${c}`)!.q) + bb.bones.get(`cabeca_${c}`)!.quaternion.angleTo(bb.rest.get(`cabeca_${c}`)!.q);
    run(rig, look, 0.25, cam);
    const early = CORPOS.map(turned);
    expect(early[0]).toBeGreaterThan(early[2]);
    run(rig, look, 5, cam);
    // the top head ends up facing the camera: its forward (−z of the bone) points at it
    const head = bb.bones.get('cabeca_topo')!, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    const to = cam.clone().sub(head.getWorldPosition(new THREE.Vector3())).normalize();
    expect(fwd.angleTo(to)).toBeLessThan(0.45);
    expect(CORPOS.map(turned).every((v) => v > 0.2)).toBe(true);
  });
  it('sem ninguém para olhar, as cabeças voltam ao descanso', () => {
    const { bb, rig } = mk(); run(rig, { ...NEUTRAL, attention: 1 }, 2, new THREE.Vector3(3, 1.8, -1)); run(rig, NEUTRAL, 4, null);
    expect(bb.bones.get('cabeca_topo')!.quaternion.angleTo(bb.rest.get('cabeca_topo')!.q)).toBeLessThan(0.03);
  });
  it('scream abre o queixo de um corpo, ou de todos, e depois fecha', () => {
    const { bb, rig } = mk(); run(rig, NEUTRAL, 0.5);
    rig.scream('esq', 0.6); run(rig, NEUTRAL, 0.3);
    expect(rig.jawOpen.esq).toBeGreaterThan(0.7); expect(rig.jawOpen.topo).toBeLessThan(0.1);
    expect(bb.bones.get('queixo_esq')!.quaternion.angleTo(bb.rest.get('queixo_esq')!.q)).toBeGreaterThan(0.3);
    run(rig, NEUTRAL, 2); expect(rig.jawOpen.esq).toBeLessThan(0.05);
    rig.scream('todos'); run(rig, NEUTRAL, 0.3);
    for (const c of CORPOS) expect(rig.jawOpen[c]).toBeGreaterThan(0.7);
  });
  it('a pose de queixo aberto abre os três', () => {
    const { rig } = mk(); run(rig, { ...NEUTRAL, jaw: 0.8 }, 1.5);
    for (const c of CORPOS) expect(rig.jawOpen[c]).toBeGreaterThan(0.6);
  });
  it('estalos de pescoço acontecem na taxa pedida e nunca sem ela', () => {
    const quiet = mk(), busy = mk(); let n = 0, m = 0, prev = 0, prevQ = 0;
    for (let k = 0; k < 600; k++) {
      busy.rig.update(1 / 60, { ...NEUTRAL, snaps: 3 }, { camLocal: null, down: DOWN, accel: STILL, cycle: 0, time: k / 60 });
      quiet.rig.update(1 / 60, NEUTRAL, { camLocal: null, down: DOWN, accel: STILL, cycle: 0, time: k / 60 });
      const a = busy.bb.bones.get('cabeca_topo')!.quaternion.angleTo(busy.bb.rest.get('cabeca_topo')!.q), q = quiet.bb.bones.get('cabeca_topo')!.quaternion.angleTo(quiet.bb.rest.get('cabeca_topo')!.q);
      if (Math.abs(a - prev) > 0.12) n++; if (Math.abs(q - prevQ) > 0.12) m++; prev = a; prevQ = q;
    }
    expect(n).toBeGreaterThan(4); expect(m).toBe(0);
  });
  it('cabelo e tiras pendem para baixo; de cabeça para baixo, viram', () => {
    const a = mk(), b = mk(), name = [...a.bb.bones.keys()].find((n) => n.startsWith(PREFIXOS.mecha + 'topo_costas'))!;
    run(a.rig, NEUTRAL, 3); run(b.rig, NEUTRAL, 3, null, { down: [0, 1, 0] });
    const tip = (r: ReturnType<typeof mk>) => P(r.rig, name + '_ponta').y - P(r.rig, name).y;
    expect(tip(a)).toBeLessThan(-0.05); expect(tip(b)).toBeGreaterThan(0.05);
  });
  it('rastejando, os braços dos lados se movem com a distância (cycle), não com o tempo', () => {
    const crawl = poseFor('chase', true), hand = (r: ReturnType<typeof mk>) => P(r.rig, 'mao_esq_1').clone();
    const a = mk(); run(a.rig, crawl, 2, null, { cycle: 0 }); const p0 = hand(a); run(a.rig, crawl, 1, null, { cycle: 0 }); const still = hand(a).distanceTo(p0);
    run(a.rig, crawl, 1, null, { cycle: 0.5 }); const moved = hand(a).distanceTo(p0);
    expect(moved).toBeGreaterThan(0.25); expect(still).toBeLessThan(moved * 0.3);
  });
  it('modelo sem mechas, tiras e dedos funciona', () => {
    const keep = MODEL.bones.map((b, i) => ({ b, i })).filter(({ b }) => !Object.values(PREFIXOS).some((p) => b.name.startsWith(p)));
    const map = new Map(keep.map(({ i }, k) => [i, k]));
    const slim: BBModel = { ...MODEL, bones: keep.map(({ b }) => ({ ...b, parent: b.parent < 0 ? -1 : map.get(b.parent)! })), cubes: MODEL.cubes.filter((c) => map.has(c.bone)).map((c) => ({ ...c, bone: map.get(c.bone)! })) };
    const { bb, rig } = mk(slim);
    expect(() => run(rig, poseFor('chase', true), 1, new THREE.Vector3(1, 1, -2))).not.toThrow();
    expect(finite(bb)).toBe(true);
  });
  it('modelo sem um osso do contrato não derruba', () => {
    const cut = new Set(['queixo_dir', 'cotovelo_esq_2', 'morte_3']);
    const idx = new Set<number>(); MODEL.bones.forEach((b, i) => { if (cut.has(b.name) || idx.has(b.parent)) idx.add(i); });
    const keep = MODEL.bones.map((b, i) => ({ b, i })).filter(({ i }) => !idx.has(i)), map = new Map(keep.map(({ i }, k) => [i, k]));
    const slim: BBModel = { ...MODEL, bones: keep.map(({ b }) => ({ ...b, parent: b.parent < 0 ? -1 : map.get(b.parent)! })), cubes: MODEL.cubes.filter((c) => map.has(c.bone)).map((c) => ({ ...c, bone: map.get(c.bone)! })) };
    const { bb, rig } = mk(slim);
    expect(() => { run(rig, poseFor('stunned', false), 0.5, new THREE.Vector3(1, 1, -2)); rig.scream('todos'); run(rig, poseFor('chase', true), 0.5); }).not.toThrow();
    expect(finite(bb)).toBe(true);
  });
  it('dt 0, dt 0,5 e dt aleatório em todos os estados não geram NaN', () => {
    const { bb, rig } = mk(); let s = 9; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const states = ['patrol', 'chase', 'windup', 'stunned', 'breaking', 'ceiling', 'dropping', 'exitLocker', 'recover', 'investigate'] as const;
    rig.update(0, NEUTRAL, { camLocal: null, down: DOWN, accel: STILL, cycle: 0, time: 0 });
    rig.update(0.5, poseFor('stunned', false), { camLocal: new THREE.Vector3(0, 0, 0), down: DOWN, accel: [900, 0, -900], cycle: NaN, time: 1 });
    for (let k = 0; k < 400; k++) rig.update(rnd() * 0.3, poseFor(states[k % states.length], k % 3 === 0), { camLocal: new THREE.Vector3(rnd() * 4 - 2, rnd() * 3, rnd() * 4 - 2), down: k % 7 ? DOWN : [0, 1, 0], accel: [rnd() * 40 - 20, 0, rnd() * 40 - 20], cycle: k * 0.07, time: k * 0.1 });
    expect(finite(bb)).toBe(true);
  });
  it('rastejando, os dois conjuntos de mãos alternam', () => {
    const { rig } = mk(), crawl = poseFor('chase', true); let flips = 0, prev = 0;
    for (let k = 0; k < 80; k++) {                 // 4 m a 3 m/s; um ciclo a cada 2,2 m
      rig.update(1 / 60, crawl, { camLocal: null, down: DOWN, accel: STILL, cycle: (k / 60) * 3 / 2.2, time: k / 60 });
      const s = Math.sign(P(rig, 'mao_esq_1').z - P(rig, 'mao_dir_1').z);
      if (prev && s && s !== prev) flips++; if (s) prev = s;
    }
    expect(flips).toBeGreaterThanOrEqual(2);
  });
  it('pendurado com o tronco inclinado: os braços caem a prumo, a mão bem abaixo do ombro', () => {
    const { rig } = mk(); run(rig, { ...poseFor('patrol', false), attention: 0, snaps: 0 }, 3);
    for (const t of ['topo_1', 'topo_2', 'esq_1', 'dir_1']) {
      const o = P(rig, `ombro_${t}`), m = P(rig, `mao_${t}`);
      expect(o.y - m.y, t).toBeGreaterThan(0.45); expect(Math.abs(m.z - o.z), t).toBeLessThan(0.18);
    }
  });
  it('perseguindo, as mãos ficam erguidas acima dos ombros o ciclo inteiro', () => {
    for (let cycle = 0; cycle < 1; cycle += 0.125) {
      const { rig } = mk(); run(rig, { ...poseFor('chase', true), attention: 0, snaps: 0 }, 1.5, null, { cycle });
      for (const t of ['topo_1', 'topo_2', 'esq_1', 'dir_1']) expect(P(rig, `mao_${t}`).y - P(rig, `ombro_${t}`).y, `${t} @ ${cycle}`).toBeGreaterThan(0.1);
    }
  });
  it('bote: os braços abertos fecham à frente em menos de 0,2 s', () => {
    const { rig } = mk(), gap = () => P(rig, 'mao_esq_1').x - P(rig, 'mao_dir_1').x;
    run(rig, poseFor('windup', false), 1); const open = gap();
    run(rig, poseFor('recover', false), 0.2);
    expect(gap()).toBeLessThan(open * 0.5);
    expect(P(rig, 'mao_esq_1').z).toBeLessThan(P(rig, 'peito_topo').z); expect(P(rig, 'mao_dir_1').z).toBeLessThan(P(rig, 'peito_topo').z);
    run(rig, poseFor('recover', false), 1.5);   // e depois soltam
    expect(P(rig, 'mao_esq_1').y).toBeLessThan(P(rig, 'peito_esq').y);
  });
  it('breaking: golpes para baixo, um lado de cada vez', () => {
    const { rig } = mk(), pose = poseFor('breaking', false); let flips = 0, prev = 0, lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 120; k++) {
      rig.update(1 / 60, pose, { camLocal: null, down: DOWN, accel: STILL, cycle: 0, time: k / 60 });
      if (k < 30) continue;
      const y = P(rig, 'mao_esq_1').y, s = Math.sign(y - P(rig, 'mao_dir_1').y);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (prev && s && s !== prev) flips++; if (s) prev = s;
    }
    expect(flips).toBeGreaterThanOrEqual(3); expect(hi - lo).toBeGreaterThan(0.25);
  });
  it('exitLocker: as mãos ficam à frente do tronco', () => {
    const { rig } = mk(); run(rig, poseFor('exitLocker', false), 1);
    for (const n of ['mao_esq_1', 'mao_dir_1']) expect(P(rig, n).z, n).toBeLessThan(P(rig, 'peito_topo').z - 0.1);
  });
  it('cabelo atrasa numa arrancada', () => {
    const a = mk(), b = mk(), name = [...a.bb.bones.keys()].find((n) => n.startsWith(PREFIXOS.mecha + 'topo_costas'))!;
    run(a.rig, NEUTRAL, 2); run(b.rig, NEUTRAL, 2); run(a.rig, NEUTRAL, 0.3); run(b.rig, NEUTRAL, 0.3, null, { accel: [0, 0, -12] });
    const back = (r: ReturnType<typeof mk>) => P(r.rig, name + '_ponta').z - P(r.rig, name).z;
    expect(back(b)).toBeGreaterThan(back(a) + 0.03);
  });
});
