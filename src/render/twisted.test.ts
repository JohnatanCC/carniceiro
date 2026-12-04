import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TwistedView, POSES, blendPose } from './twisted';
import { breakAngle, ShotgunView } from './shotgun';
import { RELOAD_TIME } from '../sim/game';
import type { Twisted, TState } from '../sim/twisted';

const mk = (state: TState): Twisted => ({ id: 0, x: 3, y: 0, z: 4, yaw: 0.5, hp: 40, state, t: 0, home: { x: 3, y: 0, z: 4 }, homeYaw: 0, path: [], repath: 0, lost: 0, dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0 });

describe('Retorcido: corpo', () => {
  it('dormindo e nocauteado ele fica deitado no chão; em pé ele é alto', () => {
    for (const [state, low] of [['asleep', true], ['down', true], ['chase', false]] as const) {
      const e = mk(state), v = new TwistedView([e]);
      for (let k = 0; k < 120; k++) v.update(1 / 30, { x: 0, y: 0, z: 0 });
      v.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(v.group);
      if (low) expect(box.max.y, state).toBeLessThan(0.75); else expect(box.max.y, state).toBeGreaterThan(1.5);
      expect(box.min.y, state).toBeGreaterThan(-0.2);
    }
  });
  it('todas as poses mudam suavemente', () => {
    const half = blendPose(POSES.asleep, POSES.lunge, 0.5);
    expect(half.spine).toBeCloseTo((POSES.asleep.spine + POSES.lunge.spine) / 2);
    for (const s of Object.keys(POSES) as TState[]) { const v = new TwistedView([mk(s)]); v.update(0.05, { x: 3, y: 0, z: 5 }); }
  });
  it('some quando está em outro andar ou longe', () => {
    const e = mk('chase'), v = new TwistedView([e]);
    v.update(0.05, { x: 3, y: 3.5, z: 4 }); expect(v.group.children[0].visible).toBe(false);
    v.update(0.05, { x: 3, y: 0, z: 6 }); expect(v.group.children[0].visible).toBe(true);
  });
});

describe('escopeta: arma na mão', () => {
  it('abre na recarga e fecha no fim', () => {
    expect(breakAngle(0)).toBe(0);
    expect(breakAngle(RELOAD_TIME * 0.5)).toBeGreaterThan(0.5);
    expect(breakAngle(0.0001)).toBeLessThan(0.01);
  });
  it('fica dentro do raio do corpo (não atravessa paredes)', () => {
    const s = new ShotgunView(); s.update(0.016, { loaded: 2, reserve: 10, reloading: 0, cooldown: 0 }, false, false, true);
    s.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    s.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material.opacity !== 0) box.expandByObject(o); });
    expect(box.min.z).toBeGreaterThan(-0.3);
  });
});
