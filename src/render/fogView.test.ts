import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildMap, H } from '../sim/map';
import { FogView, NEVOA_ALTA, NEVOA_CHAO } from './fogView';
import type { Textures } from './textures';

const map = buildMap(1), tex = { fog: new THREE.Texture() } as unknown as Textures;
const run = (f: FogView, secs: number) => {
  const cam = new THREE.PerspectiveCamera(); cam.position.set(map.spawn.x, 1.6, map.spawn.z);
  for (let t = 0; t < secs; t += 1 / 30) f.update(1 / 30, cam, 0, true, new THREE.Vector3(0, 0, -1));
};

describe('a névoa', () => {
  it('drifting banks at head height and a mist lying along the floor', () => {
    const f = new FogView(map, () => [0.3, 0.3, 0.3], tex); run(f, 4);
    const sp = f.group.children as THREE.Sprite[];
    expect(sp).toHaveLength(NEVOA_ALTA + NEVOA_CHAO);
    const low = sp.slice(NEVOA_ALTA).filter((s) => s.visible);
    expect(low.length).toBeGreaterThan(NEVOA_CHAO / 2);
    for (const s of low) { expect(s.position.y).toBeLessThan(0.7); expect(s.scale.x).toBeGreaterThan(3.9); }
    expect(low.some((s) => (s.material as THREE.SpriteMaterial).opacity > 0.02)).toBe(true);
  });
  it('breathes: a bank\'s thickness slowly rises and falls', () => {
    const f = new FogView(map, () => [0.3, 0.3, 0.3], tex); run(f, 3);
    const s = f.group.children.find((c) => c.visible) as THREE.Sprite, ops: number[] = [];
    for (let k = 0; k < 8; k++) { run(f, 0.5); ops.push((s.material as THREE.SpriteMaterial).opacity); }
    expect(Math.max(...ops) - Math.min(...ops)).toBeGreaterThan(0.005);
  });
  it('never on another floor', () => {
    const f = new FogView(map, () => [0.3, 0.3, 0.3], tex); run(f, 2);
    for (const s of f.group.children) if (s.visible) expect(s.position.y).toBeLessThan(H);
  });
});
