import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import type { Hand, Spot } from '../sim/hands';
import { HandsView, type HandsLike } from './hands';

const floor: Spot = { level: 0, x: 5.5, z: 5.5, mount: 'floor', nx: 1, nz: 0 };
const wall: Spot = { level: 1, x: 8.85, z: 5.5, mount: 'wall', nx: -1, nz: 0 }; // wall face at x = 9.2
const mk = (): HandsLike => ({
  hands: { list: [floor, wall].map((spot, id): Hand => ({ id, spot, state: 'hidden', t: 0, lit: 0, scratch: 0, goneFor: 0, moveAfter: false, who: null })) },
  player: { x: 7, y: 0, z: 5.5 },
});
const run = (v: HandsView, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) v.update(1 / 60); };

describe('A Mão: visual', () => {
  it('escondida fica sob o chão; emergindo os dedos saem; agarrando sai mais', () => {
    const g = mk(), v = new HandsView(g); run(v, 0.5);
    expect(v.tip(0).y).toBeLessThan(0);
    g.hands.list[0].state = 'emerging'; run(v, 1);
    const out = v.tip(0).y; expect(out).toBeGreaterThan(0.1);
    g.hands.list[0].state = 'grab'; run(v, 0.5);
    expect(v.tip(0).distanceTo(new THREE.Vector3(5.5, 0, 5.5))).toBeGreaterThan(out + 0.2);
    g.hands.list[0].state = 'retract'; run(v, 0.6);
    expect(v.tip(0).y).toBeLessThan(0);
  });
  it('mão de parede sai da parede na direção do corredor, à altura da cintura', () => {
    const g = mk(), v = new HandsView(g);
    g.hands.list[1].state = 'emerging'; run(v, 1);
    const t = v.tip(1); expect(t.x).toBeLessThan(9.2 - 0.1); expect(t.y - 3.5).toBeGreaterThan(0.7); expect(t.y - 3.5).toBeLessThan(1.5);
  });
  it('sumida: nem a poça aparece', () => {
    const g = mk(), v = new HandsView(g); g.hands.list[0].state = 'gone'; run(v, 1);
    expect(v.poolOpacity(0)).toBeLessThan(0.05);
    g.hands.list[0].state = 'hidden'; run(v, 2); expect(v.poolOpacity(0)).toBeGreaterThan(0.5);
  });
  it('mão que muda de ponto acompanha o novo lugar', () => {
    const g = mk(), v = new HandsView(g); g.hands.list[0].state = 'emerging'; run(v, 1);
    g.hands.list[0].spot = { ...floor, x: 20.5, z: 30.5 }; run(v, 0.1);
    expect(Math.hypot(v.tip(0).x - 20.5, v.tip(0).z - 30.5)).toBeLessThan(1);
  });
});
