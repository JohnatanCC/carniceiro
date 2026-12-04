import { describe, it, expect } from 'vitest';
import { Snapper, FaceCtl, GAZE_LIMIT, type FacePhase } from './faceCtl';
import { poseFor, type FacePose } from './choreo';

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const lcg = (s = 7) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const POSE = poseFor('patrol', false).face;
const DEG = Math.PI / 180;

describe('Snapper', () => {
  it('estalo chega ao alvo em no máximo 2 quadros', () => {
    const s = new Snapper(seq(0, 0.5, 0.9));
    let t = 0;
    while (s.angle === 0 && t < 10) { s.update(1 / 60, 'often'); t += 1 / 60; }
    expect(t).toBeLessThan(10);
    s.update(1 / 60, 'often');
    const settled = s.angle;
    s.update(1 / 60, 'often');
    expect(Math.abs(s.angle - settled)).toBeLessThan(0.01);
    expect(Math.abs(settled)).toBeGreaterThanOrEqual(20 * DEG - 1e-6);
    expect(Math.abs(settled)).toBeLessThanOrEqual(70 * DEG + 1e-6);
  });
  it('intervalos entre estalos respeitam a faixa do ritmo', () => {
    const count = (rate: FacePose['snapRate']) => { const s = new Snapper(lcg(3)); for (let i = 0; i < 3600; i++) s.update(1 / 60, rate); return s.snaps; };
    expect(count('rare')).toBeLessThanOrEqual(20);
    expect(count('rare')).toBeGreaterThanOrEqual(7);
    expect(count('often')).toBeGreaterThanOrEqual(33);
    expect(count('frantic')).toBeGreaterThan(count('often'));
  });
  it('nunca passa de 70°', () => {
    const s = new Snapper(lcg(11));
    for (let i = 0; i < 6000; i++) { s.update(1 / 60, 'frantic'); expect(Math.abs(s.angle)).toBeLessThanOrEqual(70 * DEG + 1e-6); }
  });
});

describe('FaceCtl', () => {
  it('dt grande não dispara vários estalos de uma vez nem gera NaN', () => {
    const s = new Snapper(Math.random);
    for (let i = 0; i < 50; i++) { const before = s.snaps; s.update(0.1, 'frantic'); expect(s.snaps - before).toBeLessThanOrEqual(1); }
    expect(Number.isFinite(s.angle)).toBe(true);
    const f = new FaceCtl(Math.random);
    f.update(0, POSE, { yaw: 0, pitch: 0 });
    for (let i = 0; i < 100; i++) f.update(0.1, POSE, { yaw: 3, pitch: 1 });
    expect(Number.isFinite(f.yaw) && Number.isFinite(f.pitch) && Number.isFinite(f.depth)).toBe(true);
  });
  it('ciclo aflorar → viver → afundar → escondido, na ordem', () => {
    const f = new FaceCtl(lcg(5)), seen: FacePhase[] = [f.phase];
    for (let i = 0; i < 2400; i++) { f.update(1 / 60, POSE, { yaw: 0, pitch: 0 }); if (f.phase !== seen[seen.length - 1]) seen.push(f.phase); }
    const order: FacePhase[] = ['hidden', 'emerge', 'live', 'sink'];
    expect(seen.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBe(order[(order.indexOf(seen[i - 1]) + 1) % 4]);
  });
  it('depth segue a fase', () => {
    const f = new FaceCtl(() => 0.5); f.force('live'); f.update(1 / 60, POSE, { yaw: 0, pitch: 0 });
    expect(f.depth).toBe(1);
    f.force('hidden'); f.update(1 / 60, POSE, { yaw: 0, pitch: 0 });
    expect(f.depth).toBe(0);
  });
  it('olhar respeita o atraso e o limite de giro', () => {
    const f = new FaceCtl(() => 0.5, 1.0); f.force('live');
    for (let t = 0; t < 0.8; t += 1 / 60) f.update(1 / 60, { ...POSE, attention: 1 }, { yaw: 3, pitch: 0 });
    expect(Math.abs(f.yaw)).toBeLessThan(0.05);
    for (let t = 0; t < 3; t += 1 / 60) f.update(1 / 60, { ...POSE, attention: 1 }, { yaw: 3, pitch: 0 });
    expect(f.yaw).toBeCloseTo(GAZE_LIMIT, 1);
  });
  it('atraso do olhar sorteado entre 0,3 e 1,5 s', () => {
    expect(new FaceCtl(() => 0).gazeDelay).toBeCloseTo(0.3);
    expect(new FaceCtl(() => 0.999).gazeDelay).toBeCloseTo(1.5, 2);
  });
  it('grito leva scream e jawOpen a 1 e faz o rosto aflorar', () => {
    const f = new FaceCtl(() => 0.5); f.force('hidden'); f.scream();
    for (let t = 0; t < 0.3; t += 1 / 60) f.update(1 / 60, POSE, { yaw: 0, pitch: 0 });
    expect(f.morph.scream).toBeGreaterThan(0.9);
    expect(f.morph.jawOpen).toBeGreaterThan(0.9);
    expect(f.depth).toBeGreaterThan(0.9);
  });
  it('o grito passa', () => {
    const f = new FaceCtl(() => 0.5); f.force('live'); f.scream(0.5);
    for (let t = 0; t < 2; t += 1 / 60) f.update(1 / 60, POSE, { yaw: 0, pitch: 0 });
    expect(f.morph.scream).toBeLessThan(0.1);
  });
  it('morph sempre entre 0 e 1', () => {
    const states = ['patrol', 'investigate', 'chase', 'windup', 'recover', 'stunned', 'breaking', 'ceiling', 'dropping'] as const;
    for (const s of states) {
      const f = new FaceCtl(lcg(9)), p = poseFor(s, s === 'chase').face;
      for (let i = 0; i < 1800; i++) {
        if (i % 400 === 0) f.scream();
        f.update(1 / 60, p, { yaw: Math.sin(i), pitch: Math.cos(i) });
        for (const v of Object.values(f.morph)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      }
    }
  });
});
