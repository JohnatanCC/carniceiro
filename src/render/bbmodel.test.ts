import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { parseBB, buildBB, lerBB, BB_SCALE } from './bbmodel';

const face = (uv: number[] = [0, 0, 16, 16], texture: number | null = 0) => ({ uv, texture });
const faces = () => ({ north: face(), south: face(), east: face(), west: face(), up: face(), down: face() });
const cube = (uuid: string, name: string, from: number[], to: number[], extra: object = {}) => ({ uuid, name, type: 'cube', from, to, origin: [0, 0, 0], faces: faces(), ...extra });
/** bone A at the origin holding cube a; its child B (pivot 0,16,0, turned 90° about z) holding cube b; cube c in A turned 90° about y; cube d loose at the root */
const sample = () => ({
  name: 'teste', resolution: { width: 128, height: 128 },
  elements: [
    cube('a', 'a', [0, 0, 0], [16, 16, 16]),
    cube('b', 'b', [0, 16, 0], [16, 32, 16]),
    cube('c', 'c', [0, 0, 0], [16, 16, 16], { rotation: [0, 90, 0] }),
    cube('d', 'd', [32, 0, 0], [48, 16, 16], { faces: { ...faces(), north: face([0, 0, 32, 32]), down: face([0, 0, 1, 1], null) } }),
  ],
  outliner: [{ name: 'A', origin: [0, 0, 0], children: ['a', 'c', { name: 'B', origin: [0, 16, 0], rotation: [0, 0, 90], children: ['b'] }] }, 'd'],
  textures: [{ name: 'cor.png', source: 'data:image/png;base64,AAAA' }],
});
/** bounding box of one cube's vertices after skinning (cubes are laid out in order, 24 vertices per full cube) */
function boxOf(model: ReturnType<typeof parseBB>, k: number) {
  const { mesh } = buildBB(model, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true); mesh.skeleton.update();
  const pos = mesh.geometry.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = k * 24; i < k * 24 + 24; i++) { v.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, v); b.expandByPoint(v); }
  return b;
}
const near = (b: THREE.Box3, min: number[], max: number[]) => { b.min.toArray().forEach((v, i) => expect(v).toBeCloseTo(min[i], 5)); b.max.toArray().forEach((v, i) => expect(v).toBeCloseTo(max[i], 5)); };

describe('leitor de .bbmodel', () => {
  it('lê ossos, pais e cubos', () => {
    const m = parseBB(sample());
    expect(m.bones.map((b) => b.name)).toEqual(['A', 'B', 'raiz']);
    expect(m.bones.map((b) => b.parent)).toEqual([-1, 0, -1]);
    expect(m.cubes.map((c) => [c.name, m.bones[c.bone].name])).toEqual([['a', 'A'], ['c', 'A'], ['b', 'B'], ['d', 'raiz']]);
    expect([m.width, m.height, m.textures[0].name]).toEqual([128, 128, 'cor.png']);
    expect(m.bones[1].rotation).toEqual([0, 0, 90]);
  });
  it('cubo solto na raiz vai para o osso raiz; sem cubos soltos não há osso raiz', () => {
    const s = sample(); s.outliner.pop();
    expect(parseBB(s).bones.map((b) => b.name)).toEqual(['A', 'B']);
  });
  it('erro diz o cubo, o osso ou o que falta', () => {
    const s = sample(); (s.elements[1].to as number[]).pop();
    expect(() => parseBB(s)).toThrow(/modelo: .*cubo "b"/);
    expect(() => parseBB({ name: 'x' })).toThrow(/modelo:/);
    expect(() => parseBB(null)).toThrow(/modelo:/);
    const t = sample(); (t.elements[0] as { type: string }).type = 'mesh';
    expect(() => parseBB(t)).toThrow(/modelo: .*"a".*cubo/);
    const u = sample(); (u.outliner[0] as { children: unknown[] }).children.push({ name: 'A', origin: [0, 0, 0], children: [] });
    expect(() => parseBB(u)).toThrow(/modelo: .*dois ossos.*"A"/);
    const w = sample(); (w.outliner[0] as { children: unknown[] }).children.push('zzz');
    expect(() => parseBB(w)).toThrow(/modelo: .*osso "A"/);
  });
  it('a malha é uma só e os cantos ficam no lugar, em metros', () => {
    const m = parseBB(sample()), { mesh, bones } = buildBB(m, new THREE.MeshBasicMaterial());
    expect(mesh).toBeInstanceOf(THREE.SkinnedMesh);
    expect(mesh.geometry.groups.length).toBeLessThanOrEqual(1);
    expect([...bones.keys()]).toEqual(['A', 'B', 'raiz']);
    expect(BB_SCALE).toBe(1 / 16);
    near(boxOf(m, 0), [0, 0, 0], [1, 1, 1]);
    // b hangs from B, which is turned 90° about z round (0,16,0): (x, y−16) → (−(y−16), x)
    near(boxOf(m, 2), [-1, 1, 0], [0, 2, 1]);
  });
  it('cubo com rotação própria gira em torno da sua origem', () => {
    near(boxOf(parseBB(sample()), 1), [0, 0, -1], [1, 1, 0]);
  });
  it('mexer um osso leva os cubos dele', () => {
    const m = parseBB(sample()), { mesh, bones } = buildBB(m, new THREE.MeshBasicMaterial());
    bones.get('B')!.rotation.set(0, 0, 0);
    mesh.updateMatrixWorld(true); mesh.skeleton.update();
    const pos = mesh.geometry.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 48; i < 72; i++) { v.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, v); b.expandByPoint(v); }
    near(b, [0, 1, 0], [1, 2, 1]);
  });
  it('UV em pixels vira 0..1 com v invertido; face sem textura não gera triângulos', () => {
    const m = parseBB(sample()), { mesh } = buildBB(m, new THREE.MeshBasicMaterial()), uv = mesh.geometry.attributes.uv;
    expect(mesh.geometry.attributes.position.count).toBe(3 * 24 + 20);
    // d is the last cube: its north face comes first
    const us = new Set<number>(), vs = new Set<number>();
    for (let i = 72; i < 76; i++) { us.add(uv.getX(i)); vs.add(uv.getY(i)); }
    expect([...us].sort()).toEqual([0, 0.25]); expect([...vs].sort()).toEqual([0.75, 1]);
    expect(mesh.geometry.index!.count).toBe((3 * 6 + 5) * 6);
  });
  it('rest guarda a pose de descanso de cada osso', () => {
    const { rest, bones } = buildBB(parseBB(sample()), new THREE.MeshBasicMaterial());
    expect(rest.get('B')!.p.toArray()).toEqual([0, 1, 0]);
    expect(rest.get('B')!.q.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2))).toBeCloseTo(0, 5);
    bones.get('B')!.quaternion.identity();
    expect(rest.get('B')!.q.w).not.toBe(1);
  });
  it('lerBB: arquivo ruim não lança; devolve um modelo vazio e o erro, e o vazio monta', () => {
    const bad = lerBB('{ isto não é json');
    expect(bad.erro).toMatch(/^modelo: /); expect(bad.model.cubes).toEqual([]); expect(bad.model.bones).toEqual([]);
    const mesh = lerBB(JSON.stringify({ elements: [{ uuid: 'a', name: 'malha', type: 'mesh' }], outliner: ['a'] }));
    expect(mesh.erro).toContain('malha'); expect(mesh.model.cubes).toEqual([]);
    expect(() => buildBB(bad.model, new THREE.MeshBasicMaterial())).not.toThrow();
    const ok = lerBB(JSON.stringify({ elements: [], outliner: [] })); expect(ok.erro).toBeNull();
  });
});
