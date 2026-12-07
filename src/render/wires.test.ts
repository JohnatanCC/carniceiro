import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { WiresView } from './wires';
import { H } from '../sim/map';
import { FENCE_LIFE } from '../sim/zelador';

const at = (m: THREE.InstancedMesh, i: number) => { const x = new THREE.Matrix4(); m.getMatrixAt(i, x); const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); x.decompose(p, q, s); return { p, s }; };
describe('WiresView', () => {
  it('draws the trail and the red wire apart, each in the middle of its cell on its floor', () => {
    const v = new WiresView();
    v.update([{ level: 0, cx: 3, cz: 4, t: 5, red: false }, { level: 1, cx: 7, cz: 2, t: 5, red: true }, { level: 0, cx: 1, cz: 1, t: 5, red: false }], []);
    expect(v.trail.count).toBe(2); expect(v.red.count).toBe(1); expect(v.thorns.count).toBe(1); expect(v.fence.count).toBe(0);
    const a = at(v.trail, 0).p; expect(a.x).toBeCloseTo(3.5); expect(a.z).toBeCloseTo(4.5); expect(a.y).toBeGreaterThan(0); expect(a.y).toBeLessThan(0.1);
    const b = at(v.red, 0).p; expect(b.x).toBeCloseTo(7.5); expect(b.y).toBeGreaterThan(H); expect(b.y).toBeLessThan(H + 0.1);
    v.dispose();
  });
  it('red wire shoots up as it comes and settles lower', () => {
    const v = new WiresView();
    v.update([{ level: 0, cx: 3, cz: 4, t: 0.02, red: true }], []); const young = at(v.thorns, 0).s.y;
    v.update([{ level: 0, cx: 3, cz: 4, t: 0.15, red: true }], []); const up = at(v.thorns, 0).s.y;
    v.update([{ level: 0, cx: 3, cz: 4, t: 5, red: true }], []); const old = at(v.thorns, 0).s.y;
    expect(up).toBeGreaterThan(young); expect(up).toBeGreaterThan(old); expect(old).toBeGreaterThan(0.2);
  });
  it('a fence rises to the ceiling, stands, and sinks at the end', () => {
    const v = new WiresView();
    const h = (t: number) => { v.update([], [{ level: 1, cx: 5, cz: 5, t }]); return at(v.fence, 0); };
    expect(h(0.05).s.y).toBeLessThan(0.5); expect(h(2).s.y).toBeCloseTo(1); expect(h(FENCE_LIFE - 0.05).s.y).toBeLessThan(0.5);
    const f = h(2); expect(f.p.x).toBeCloseTo(5.5); expect(f.p.y).toBeCloseTo(H + H / 2, 1);
  });
  it('more wire than it can draw is cut, not an error', () => {
    const v = new WiresView(undefined, 4);
    v.update(Array.from({ length: 9 }, (_, i) => ({ level: 0, cx: i, cz: 0, t: 1, red: false })), []);
    expect(v.trail.count).toBe(4);
  });
});
