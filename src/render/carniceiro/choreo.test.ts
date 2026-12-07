import { describe, it, expect } from 'vitest';
import type { MState } from '../../sim/monster';
import { poseFor, blendPose, transitionTime } from './choreo';

const ALL_STATES: MState[] = ['patrol', 'wait', 'investigate', 'chase', 'windup', 'recover', 'breaking', 'stunned', 'search', 'toLocker', 'inLocker', 'exitLocker', 'ceiling', 'dropping'];

describe('poseFor', () => {
  it('todo estado tem pose, com números finitos', () => {
    for (const s of ALL_STATES) for (const v of Object.values(poseFor(s, false))) if (typeof v === 'number') expect(Number.isFinite(v), s).toBe(true);
  });
  it('perseguição deita à frente, ondula mais e rasteja', () => {
    const p = poseFor('patrol', false), c = poseFor('chase', true);
    expect(c.lean).toBeGreaterThan(p.lean + 0.15); expect(c.wave).toBeGreaterThan(p.wave); expect(c.pulse).toBeGreaterThan(p.pulse);
    expect(c.maos).toBe('rastejar'); expect(c.attention).toBe(1);
  });
  it('calmo, ele fica alto, inclinado para a frente e de mãos caídas', () => {
    for (const s of ['patrol', 'wait', 'search', 'toLocker'] as MState[]) {
      const p = poseFor(s, false);
      expect(p.rise, s).toBeGreaterThanOrEqual(0.2); expect(p.lean, s).toBeGreaterThanOrEqual(0.2); expect(p.lean, s).toBeLessThanOrEqual(0.45); expect(p.maos, s).toBe('pendurado');
    }
  });
  it('perseguindo, ele continua erguido (não afunda na gosma)', () => { expect(poseFor('chase', true).rise).toBeGreaterThan(0); });
  it('patrulhando enquanto persegue usa a pose de perseguição', () => {
    expect(poseFor('search', true).maos).toBe('rastejar');
    expect(poseFor('windup', true).maos).toBe('aberto');
  });
  it('dentro do armário fica invisível; indo até ele e saindo, visível', () => {
    expect(poseFor('inLocker', false).visible).toBe(false);
    expect(poseFor('toLocker', false).visible).toBe(true);
    expect(poseFor('exitLocker', false).visible).toBe(true); expect(poseFor('exitLocker', false).maos).toBe('agarrar');
  });
  it('o bote se arma: recua, enrola a cauda, abre os braços e a boca', () => {
    const w = poseFor('windup', true);
    expect(w.lean).toBeLessThan(0); expect(w.coil).toBeGreaterThan(0.5); expect(w.jaw).toBeGreaterThan(0.5); expect(w.spread).toBeGreaterThan(0.4);
  });
  it('atordoado convulsiona e se debate; no teto a cauda fica recolhida', () => {
    expect(poseFor('stunned', false).convulse).toBe(1); expect(poseFor('stunned', false).maos).toBe('debater');
    expect(poseFor('ceiling', false).coil).toBe(1); expect(poseFor('ceiling', false).maos).toBe('teto');
    expect(poseFor('breaking', false).maos).toBe('golpear');
  });
  it('devolve cópias (mexer numa pose não muda a tabela)', () => {
    const a = poseFor('patrol', false), lean = a.lean; a.lean = 99;
    expect(poseFor('patrol', false).lean).toBe(lean);
  });
});
describe('blendPose e transitionTime', () => {
  it('k = 0 é a primeira, k = 1 a segunda, no meio os números se misturam', () => {
    const a = poseFor('patrol', false), b = poseFor('chase', true);
    expect(blendPose(a, b, 0)).toEqual(a); expect(blendPose(a, b, 1)).toEqual(b);
    expect(blendPose(a, b, 0.5).lean).toBeCloseTo((a.lean + b.lean) / 2, 6);
    expect(blendPose(a, b, 0.4).maos).toBe(a.maos); expect(blendPose(a, b, 0.6).maos).toBe(b.maos);
  });
  it('o bote e a queda entram bruscos; o resto leva de 0,15 a 0,4 s', () => {
    expect(transitionTime('windup')).toBeLessThan(0.1); expect(transitionTime('dropping')).toBeLessThanOrEqual(0.1);
    for (const s of ALL_STATES) if (s !== 'windup' && s !== 'dropping') { expect(transitionTime(s)).toBeGreaterThanOrEqual(0.15); expect(transitionTime(s)).toBeLessThanOrEqual(0.4); }
  });
});
