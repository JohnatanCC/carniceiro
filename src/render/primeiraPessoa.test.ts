import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import type { BBModel } from './bbmodel';
import { recorte, Peca, dobrar, CarniceiroFP, ZeladorFP, ataqueFP } from './primeiraPessoa';
import { carniceiroModelo } from './carniceiro';
import { zeladorModelo } from './zelador';
import { sonModelo } from './sonhador';

const face = { uv: [0, 0, 1, 1] as [number, number, number, number], texture: 0 };
const cube = (name: string, bone: number, from: [number, number, number], to: [number, number, number]) => ({ name, bone, from, to, origin: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], faces: { north: face } });
const M: BBModel = {
  name: 't', width: 16, height: 16, textures: [{ name: 'x', source: '' }],
  bones: [
    { name: 'corpo', parent: -1, origin: [0, 10, 0], rotation: [0, 0, 0] },
    { name: 'braco', parent: 0, origin: [4, 20, 0], rotation: [0, 0, 0] },
    { name: 'mao', parent: 1, origin: [4, 12, 0], rotation: [0, 0, 0] },
    { name: 'arma', parent: 2, origin: [4, 11, 0], rotation: [0, 0, 0] },
    { name: 'cabeca', parent: 0, origin: [0, 24, 0], rotation: [0, 0, 0] },
  ],
  cubes: [cube('tronco', 0, [-3, 10, -1], [3, 22, 1]), cube('braco', 1, [3, 12, -1], [5, 20, 1]), cube('mao', 2, [3, 10, -1], [5, 12, 1]), cube('arma', 3, [3.5, 10, -8], [4.5, 11, 2]), cube('cabeca', 4, [-2, 22, -2], [2, 26, 2])],
};
const W = new THREE.Vector3(), mesh = (p: Peca, bone: string) => { p.group.updateMatrixWorld(true); return p.bb.bones.get(bone)!.getWorldPosition(W).clone(); };

describe('recorte: a piece cut out of a model', () => {
  it('keeps the bones below the roots and their cubes, and leaves out what is asked', () => {
    const r = recorte(M, ['braco'], ['arma']);
    expect(r.bones.map((b) => b.name)).toEqual(['braco', 'mao']);
    expect(r.bones[0].parent).toBe(-1); expect(r.bones[1].parent).toBe(0);
    expect(r.cubes.map((c) => c.name)).toEqual(['braco', 'mao']);
    expect(r.cubes.map((c) => c.bone)).toEqual([0, 1]);
    expect(r.textures).toBe(M.textures); expect(r.width).toBe(16);
  });
  it('takes several roots, and a missing name gives nothing for it', () => {
    const r = recorte(M, ['cabeca', 'braco', 'nada']);
    expect(r.bones.map((b) => b.name).sort()).toEqual(['arma', 'braco', 'cabeca', 'mao']);
    expect(recorte(M, ['nada']).cubes).toHaveLength(0);
  });
});

describe('Peca and dobrar: a forearm bent at the wrist', () => {
  it('puts the grip point at the origin of its group', () => {
    const p = new Peca(recorte(M, ['braco'], ['arma']), new THREE.MeshBasicMaterial(), [4, 11, 0]);
    expect(mesh(p, 'mao').distanceTo(new THREE.Vector3(0, 1 / 16, 0))).toBeLessThan(1e-6);
  });
  it('keeps the hand where it was and swings the elbow toward the direction asked', () => {
    const p = new Peca(recorte(M, ['braco'], ['arma']), new THREE.MeshBasicMaterial(), [4, 11, 0]);
    const wrist = mesh(p, 'mao');
    dobrar(p.bb, 'braco', 'mao', new THREE.Vector3(0, 0, 1));
    expect(mesh(p, 'mao').distanceTo(wrist)).toBeLessThan(1e-6);
    const elbow = mesh(p, 'braco').sub(wrist);
    expect(elbow.z).toBeCloseTo(8 / 16, 5); expect(Math.abs(elbow.y)).toBeLessThan(1e-6);
    // the hand itself does not turn
    p.group.updateMatrixWorld(true);
    const q = p.bb.bones.get('mao')!.getWorldQuaternion(new THREE.Quaternion());
    expect(q.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
  });
});

describe('the attack as the nightmare himself sees it', () => {
  it('reads the sim state: a wind-up while held, a lunge, the blow, the pause and back', () => {
    expect(ataqueFP('pronto', 0, false)).toBe('pronto');
    expect(ataqueFP('segurando', 0, false)).toBe('carrega');
    expect(ataqueFP('investida', 0, false)).toBe('investida');
    expect(ataqueFP('golpe', 0, false)).toBe('golpe');
    expect(ataqueFP('pausa', 0, false)).toBe('pausa');
    expect(ataqueFP('pronto', 1.5, false)).toBe('atordoado');
    expect(ataqueFP('pronto', 0, true)).toBe('quebrando');
  });
});

describe('the nightmares in first person, from the game\'s own files', () => {
  const run = (v: CarniceiroFP | ZeladorFP, attack: string, s: number) => { for (let t = 0; t < s; t += 1 / 60) v.update(1 / 60, { attack: attack as never, stun: 0, breaking: false, moving: false, running: false, visible: true }); };
  it('the Carniceiro shows the two people on his sides, five arms each, and throws their hands forward in the blow', () => {
    const v = new CarniceiroFP(carniceiroModelo());
    const names = [...v.bones()];
    for (const s of ['esq', 'dir']) for (let i = 1; i <= 5; i++) expect(names).toContain(`mao_${s}_${i}`);
    expect(names).not.toContain('cabeca_topo');
    run(v, 'pronto', 1); const at = v.alcance();
    run(v, 'golpe', 0.12); const hit = v.alcance();
    expect(hit).toBeLessThan(at - 0.05);   // the hands go out ahead (−z: away from the eye)
  });
  it('the Zelador holds his blade, and the blow sweeps it across the view', () => {
    const v = new ZeladorFP(zeladorModelo());
    expect([...v.bones()]).toContain('espada');
    run(v, 'pronto', 1); const a = v.ponta();
    run(v, 'golpe', 0.12); const b = v.ponta();
    expect(Math.abs(b.x - a.x)).toBeGreaterThan(0.05);
  });
  it('every dreamer file has the forearms the first-person arms are cut from', () => {
    for (const q of ['denis', 'bianca', 'emy', 'douglas'] as const) {
      const r = recorte(sonModelo(q), ['antebraco_dir', 'antebraco_esq'], ['arma']);
      expect(r.bones.map((b) => b.name).sort()).toEqual(['antebraco_dir', 'antebraco_esq', 'mao_dir', 'mao_esq']);
      expect(r.cubes.length).toBeGreaterThan(3);
    }
  });
});
