import { describe, it, expect } from 'vitest';
import type { MState } from '../../sim/monster';
import { poseFor, blendPose, transitionTime } from './choreo';

const ALL_STATES: MState[] = ['patrol', 'wait', 'investigate', 'chase', 'windup', 'recover', 'breaking', 'stunned', 'search', 'toLocker', 'inLocker', 'exitLocker', 'ceiling', 'dropping'];

describe('poseFor', () => {
  it('perseguição inclina mais e pulsa mais rápido que patrulha', () => {
    const p = poseFor('patrol', false), c = poseFor('chase', true);
    expect(c.body.lean).toBeGreaterThan(p.body.lean);
    expect(c.body.pulse).toBeGreaterThan(p.body.pulse);
    expect(c.arms).toBe('crawl');
    expect(c.face.attention).toBe(1);
  });
  it('patrulhando enquanto persegue usa a pose de perseguição', () => {
    expect(poseFor('search', true).arms).toBe('crawl');
  });
  it('dentro do armário fica invisível', () => {
    for (const s of ['inLocker', 'exitLocker'] as const) expect(poseFor(s, false).visible).toBe(false);
  });
  it('andando até o armário continua visível (ele anda e faz barulho no corredor)', () => {
    expect(poseFor('toLocker', false).visible).toBe(true);
  });
  it('teto achata e alarga; queda estica', () => {
    expect(poseFor('ceiling', false).body.stretchY).toBeLessThan(0.6);
    expect(poseFor('ceiling', false).body.squash).toBeGreaterThan(1.2);
    expect(poseFor('dropping', false).body.stretchY).toBeGreaterThan(1.2);
  });
  it('atordoado convulsiona; bote abre os braços', () => {
    expect(poseFor('stunned', false).body.convulse).toBe(1);
    expect(poseFor('windup', true).arms).toBe('spread');
  });
  it('todo estado tem pose', () => {
    for (const s of ALL_STATES) expect(poseFor(s, false)).toBeDefined();
  });
  it('devolve cópias (mexer numa pose não muda a tabela)', () => {
    const a = poseFor('patrol', false); a.body.lean = 99;
    expect(poseFor('patrol', false).body.lean).toBe(0);
  });
});

describe('transição', () => {
  it('bote é instantâneo, o resto entre 0,15 e 0,4 s', () => {
    expect(transitionTime('windup')).toBe(0);
    for (const s of ALL_STATES.filter((s) => s !== 'windup')) {
      expect(transitionTime(s)).toBeGreaterThanOrEqual(0.15);
      expect(transitionTime(s)).toBeLessThanOrEqual(0.4);
    }
  });
  it('blendPose interpola números e troca o modo dos braços na metade', () => {
    const a = poseFor('patrol', false), b = poseFor('chase', true);
    expect(blendPose(a, b, 0.5).body.lean).toBeCloseTo((a.body.lean + b.body.lean) / 2);
    expect(blendPose(a, b, 0.5).face.attention).toBeCloseTo((a.face.attention + b.face.attention) / 2);
    expect(blendPose(a, b, 0.4).arms).toBe(a.arms);
    expect(blendPose(a, b, 0.6).arms).toBe(b.arms);
  });
});
