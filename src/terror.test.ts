import { describe, it, expect } from 'vitest';
import { terrorBand, isChase, pesHidden, pesBand, TERROR_BANDS } from './terror';
import type { SnapPlayer } from './sim/match';

const FREE = { mode: 'livre' as const, locker: -1, t: 0, cooldown: 0, stealth: 0 };

describe('terrorBand', () => {
  it('silent beyond 32 m', () => { expect(terrorBand(32.01, false)).toBeNull(); });
  it('the edges 32 / 16 / 8 m', () => {
    expect(terrorBand(32, false)).toBe(0);
    expect(terrorBand(16.01, false)).toBe(0);
    expect(terrorBand(16, false)).toBe(1);
    expect(terrorBand(8.01, false)).toBe(1);
    expect(terrorBand(8, false)).toBe(2);
    expect(terrorBand(0, false)).toBe(2);
  });
  it('a chase wins over the distance', () => { expect(terrorBand(11, true)).toBe(3); expect(terrorBand(40, true)).toBe(3); });
  it('a hidden nightmare makes no sound, chase or not', () => { expect(terrorBand(4, false, true)).toBeNull(); expect(terrorBand(4, true, true)).toBeNull(); });
  it('the four sections of the track, in order', () => {
    expect(TERROR_BANDS.map((b) => [b.from, b.to])).toEqual([[0, 29], [29, 59], [59, 88], [88, Infinity]]);
  });
});

describe('isChase', () => {
  const pes = (x: number, z: number, running: boolean, attack: 'pronto' | 'investida' = 'pronto'): SnapPlayer => ({
    id: 'p', side: 'pesadelo', x, y: 0, z, yaw: 0, moving: true, running, sneaking: false, vault: null, ack: 0,
    speedMul: 1, frozen: false, forward: attack === 'investida', prompt: null, pes: { attack, stun: 0, breaking: false, power: FREE },
  });
  const me = { x: 0, y: 0, z: 0 };
  it('running, near and in sight', () => { expect(isChase(pes(0, 10, true), me, true)).toBe(true); });
  it('a lunge counts as running', () => { expect(isChase(pes(0, 5, false, 'investida'), me, true)).toBe(true); });
  it('walking is no chase', () => { expect(isChase(pes(0, 5, false), me, true)).toBe(false); });
  it('beyond 12 m is no chase', () => { expect(isChase(pes(0, 12.5, true), me, true)).toBe(false); });
  it('out of sight is no chase', () => { expect(isChase(pes(0, 5, true), me, false)).toBe(false); });
  it('another floor is no chase', () => { expect(isChase({ ...pes(0, 5, true), y: 3 }, me, true)).toBe(false); });
});

describe('pesHidden', () => {
  const P = (mode: 'livre' | 'teleporte' | 'armario' | 'saindo' | 'matando' | 'abrindo', stealth = 0) => ({ attack: 'pronto' as const, stun: 0, breaking: false, power: { ...FREE, mode, stealth } });
  it('silent in the power and in the quiet seconds after it', () => {
    for (const m of ['teleporte', 'armario', 'saindo', 'matando'] as const) expect(pesHidden(P(m))).toBe(true);
    expect(pesHidden(P('livre', 3))).toBe(true);
    expect(pesHidden(P('livre'))).toBe(false); expect(pesHidden(P('abrindo'))).toBe(false); expect(pesHidden(undefined)).toBe(false);
  });
});

describe('pesBand: a música que o próprio pesadelo ouve', () => {
  it('nada além de 16 m; perto e muito perto como o sonhador; a perseguição acima de tudo', () => {
    expect(pesBand(Infinity, false)).toBeNull(); expect(pesBand(20, false)).toBeNull(); expect(pesBand(16.01, false)).toBeNull();
    expect(pesBand(16, false)).toBe(1); expect(pesBand(8, false)).toBe(2); expect(pesBand(2, false)).toBe(2);
    expect(pesBand(10, true)).toBe(3); expect(pesBand(Infinity, true)).toBe(3);
  });
});
