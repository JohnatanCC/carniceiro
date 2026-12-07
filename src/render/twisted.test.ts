import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TwistedView, POSES, blendPose } from './twisted';
import { breakAngle, ShotgunView } from './shotgun';
import { RELOAD_TIME } from '../sim/game';
import type { Twisted, TState } from '../sim/twisted';

const mk = (state: TState): Twisted => ({ id: 0, x: 3, y: 0, z: 4, yaw: 0.5, hp: 40, state, t: 0, home: { x: 3, y: 0, z: 4 }, homeYaw: 0, path: [], repath: 0, lost: 0, dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0, target: null });

describe('Retorcido: corpo', () => {
  it('dormindo e nocauteado ele fica deitado no chão; em pé ele é alto', () => {
    for (const [state, low] of [['asleep', true], ['down', true], ['chase', false]] as const) {
      const e = mk(state), v = new TwistedView([e]);
      for (let k = 0; k < 120; k++) v.update(1 / 30, { x: 0, y: 0, z: 0 });
      v.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(v.group);
      if (low) expect(box.max.y, state).toBeLessThan(0.75); else expect(box.max.y, state).toBeGreaterThan(1.3); // hunched, but tall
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

describe('Retorcido: fluidez', () => {
  /** every joint angle and the root position, flattened */
  const snap = (v: TwistedView) => { const out: number[] = []; v.group.traverse((o) => { if (!(o instanceof THREE.Mesh)) out.push(o.rotation.x, o.rotation.y, o.rotation.z, o.position.x, o.position.y, o.position.z); }); return out; };
  const maxJump = (a: number[], b: number[]) => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);
  const run = (e: Twisted, v: TwistedView, secs: number, vx = 0) => {
    let worst = 0, prev = snap(v);
    for (let k = 0; k < secs * 60; k++) { e.x += vx / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); const cur = snap(v); worst = Math.max(worst, maxJump(prev, cur) - Math.abs(vx) / 60); prev = cur; }
    return worst;
  };
  it('troca de estado sem saltos: nenhuma junta pula de um quadro para o outro', () => {
    // a lunge and a shot hit are violent on purpose: they may move faster, but still never snap
    for (const [a, b, lim] of [['chase', 'windup', 0.15], ['windup', 'lunge', 0.3], ['lunge', 'recover', 0.15], ['chase', 'recoil', 0.3], ['asleep', 'waking', 0.15], ['chase', 'down', 0.2], ['down', 'rising', 0.15], ['dodge', 'chase', 0.15]] as [TState, TState, number][]) {
      const e = mk(a), v = new TwistedView([e]);
      run(e, v, 2, MOVING(a));
      e.state = b; e.t = 0;
      const worst = run(e, v, 1.5);
      expect(worst, `${a} → ${b}`).toBeLessThan(lim);
    }
  });
  it('no mesmo estado ele se mexe de leve, sem tremedeira', () => {
    for (const s of Object.keys(POSES) as TState[]) {
      const e = mk(s); e.yaw = s === 'dodge' ? 0 : Math.PI / 2; const v = new TwistedView([e]); run(e, v, 1, MOVING(s)); // forward, or sideways when dodging
      // running legs swing fast (up to ~10 rad/s at the hip); standing still everything stays slow
      expect(run(e, v, 3, MOVING(s)), s).toBeLessThan(MOVING(s) ? 0.2 : 0.1);
    }
  });
  it('os passos acompanham o chão: parado não anda, e o dobro da velocidade dá o dobro de passos', () => {
    const hipSwings = (speed: number) => {
      const e = mk('chase'); e.yaw = Math.PI / 2; const v = new TwistedView([e]); run(e, v, 1, speed); // walks forward along +x
      const leg = () => v.group.getObjectByName('legR')!.rotation.x;
      let crossings = 0, last = 0, mean = 0; const vals: number[] = [];
      for (let k = 0; k < 180; k++) { e.x += speed / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); vals.push(leg()); }
      mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      for (const x of vals) { const s = Math.sign(x - mean); if (s && last && s !== last) crossings++; if (s) last = s; }
      const amp = Math.max(...vals) - Math.min(...vals);
      return { crossings, amp };
    };
    const still = hipSwings(0), slow = hipSwings(1.8), fast = hipSwings(3.6);
    expect(still.amp).toBeLessThan(0.15);
    expect(fast.amp).toBeGreaterThan(0.4);
    expect(fast.crossings / slow.crossings).toBeGreaterThan(1.5);
  });
});
const MOVING = (s: TState) => (s === 'chase' ? 3.6 : s === 'home' ? 1.6 : s === 'dodge' ? 2.4 : 0);

describe('Retorcido: pés e pernas (revisão)', () => {
  const foot = (v: TwistedView, name: string) => { v.group.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(v.group.getObjectByName(name)!.matrixWorld); };
  it('pé direito fica à direita e o esquerdo à esquerda (pernas não cruzam)', () => {
    for (const s of ['chase', 'dodge'] as TState[]) {
      const e = mk(s); e.yaw = 0; const v = new TwistedView([e]);
      for (let k = 0; k < 90; k++) v.update(1 / 60, { x: 0, y: 0, z: 0 });
      // model +x is the creature's left when it faces +z… whichever: the two feet sit on their own hip's side
      expect(foot(v, 'legREnd').x - e.x, s).toBeGreaterThan(0.06);
      expect(foot(v, 'legLEnd').x - e.x, s).toBeLessThan(-0.06);
    }
  });
  it('andando de lado (desviando), o pé apoiado não escorrega nem entra no chão', () => {
    const e = mk('dodge'); e.yaw = 0; const v = new TwistedView([e]);
    let worst = 0, low = 0, prev: THREE.Vector3 | null = null;
    for (let k = 0; k < 240; k++) {
      e.x += 2.4 / 60; v.update(1 / 60, { x: e.x, y: 0, z: 0 });
      const f = foot(v, 'legREnd'); low = Math.min(low, f.y);
      if (k > 90 && prev && f.y < 0.003 && prev.y < 0.003) worst = Math.max(worst, Math.hypot(f.x - prev.x, f.z - prev.z) * 60);
      prev = f;
    }
    expect(worst).toBeLessThan(0.6); // m/s of slide while planted
    expect(low).toBeGreaterThan(-0.03);
  });
  it('ao parar no meio do passo, os dois pés voltam ao chão', () => {
    const e = mk('chase'); e.yaw = 0; const v = new TwistedView([e]);
    for (let k = 0; k < 47; k++) { e.z += 3.6 / 60; v.update(1 / 60, { x: e.x, y: 0, z: e.z }); }
    for (let k = 0; k < 90; k++) v.update(1 / 60, { x: e.x, y: 0, z: e.z });
    expect(foot(v, 'legREnd').y).toBeLessThan(0.05); expect(foot(v, 'legLEnd').y).toBeLessThan(0.05);
  });
  it('correndo, os braços balançam de verdade', () => {
    const e = mk('chase'); e.yaw = 0; const v = new TwistedView([e]); const a: number[] = [];
    for (let k = 0; k < 240; k++) { e.z += 3.6 / 60; v.update(1 / 60, { x: e.x, y: 0, z: e.z }); if (k > 90) a.push(v.group.getObjectByName('armR')!.rotation.x); }
    expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(0.5);
  });
  it('voltando a aparecer (estava longe), já está na pose do estado atual', () => {
    const e = mk('asleep'); const v = new TwistedView([e]);
    for (let k = 0; k < 30; k++) v.update(1 / 60, { x: 3, y: 0, z: 4 });
    v.update(1 / 60, { x: 100, y: 0, z: 100 }); e.state = 'chase'; e.t = 5;
    v.update(1 / 60, { x: 3, y: 0, z: 6 });
    v.group.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(v.group).max.y).toBeGreaterThan(1.3);
  });
});
