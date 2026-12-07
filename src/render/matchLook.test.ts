import { describe, it, expect } from 'vitest';
import { spectateTarget, aurasFor, pesAnim, scratchAlpha } from './matchLook';
import type { SnapPlayer, WorldState } from '../sim/match';
import { SCRATCH_LIFE } from '../sim/mrules';

const son = (id: string, life: string, extra: Partial<NonNullable<SnapPlayer['son']>> = {}): SnapPlayer => ({
  id, side: 'sonhador', x: 1, y: 0, z: 2, yaw: 0, moving: false, running: false, sneaking: false, vault: null, ack: 0,
  speedMul: 1, frozen: false, forward: false, prompt: null,
  son: { hp: 4, chances: 3, life, respawn: 0, keys: 0, medkit: 0, loaded: 2, reserve: 10, reloading: 0, action: null, skill: null, aura: false, corpse: null, hide: null, caught: false, ...extra } as SnapPlayer['son'],
});
const FREE = { mode: 'livre' as const, locker: -1, t: 0, cooldown: 0, stealth: 0 };
const pes = (id: string): SnapPlayer => ({
  id, side: 'pesadelo', x: 5, y: 0, z: 5, yaw: 0, moving: false, running: false, sneaking: false, vault: null, ack: 0,
  speedMul: 1, frozen: false, forward: false, prompt: null, pes: { attack: 'pronto', stun: 0, breaking: false, power: FREE },
});
const world = (w: Partial<WorldState> = {}): WorldState => ({
  searched: '', loot: '', pallets: '', lockers: '', dropped: [], doors: { keys: 0, need: 3, open: false, timer: null, spikes: false }, alerts: [], scratches: [], result: null, ...w,
});

describe('spectateTarget', () => {
  it('nobody alive: null', () => {
    expect(spectateTarget([son('a', 'morto'), son('b', 'fugiu'), pes('p')], 'a', 0)).toBeNull();
  });
  it('the living dreamers in order, the pick going round', () => {
    const ps = [son('me', 'morto'), son('b', 'vivo'), pes('p'), son('c', 'vivo')];
    expect(spectateTarget(ps, 'me', 0)).toBe('b');
    expect(spectateTarget(ps, 'me', 1)).toBe('c');
    expect(spectateTarget(ps, 'me', 2)).toBe('b');
    expect(spectateTarget(ps, 'me', -1)).toBe('c');
  });
  it('never yourself', () => {
    expect(spectateTarget([son('me', 'vivo')], 'me', 0)).toBeNull();
  });
});

describe('aurasFor', () => {
  it('a dreamer sees teammates\' bodies and keys on the floor, not the dreamers', () => {
    const players = [son('me', 'vivo', { aura: true }), son('b', 'morto', { corpse: { x: 3, y: 0, z: 4 } }), son('c', 'vivo', { aura: true })];
    const a = aurasFor({ players, world: world({ dropped: [{ id: 1, x: 7, y: 0, z: 8, n: 2 }] }), meState: players[0] }, 'sonhador');
    expect(a).toEqual([{ kind: 'corpse', x: 3, y: 0, z: 4 }, { kind: 'keys', x: 7, y: 0, z: 8 }]);
  });
  it('a dreamer does not see its own body', () => {
    const players = [son('me', 'morto', { corpse: { x: 3, y: 0, z: 4 } })];
    expect(aurasFor({ players, world: world(), meState: players[0] }, 'sonhador')).toEqual([]);
  });
  it('a nightmare sees only the dreamers with aura (alive or down)', () => {
    const players = [pes('me'), son('b', 'vivo', { aura: true }), son('c', 'vivo'), son('d', 'morto', { aura: true, corpse: { x: 9, y: 0, z: 9 } }), son('e', 'fugiu', { aura: true })];
    const a = aurasFor({ players, world: world({ dropped: [{ id: 1, x: 7, y: 0, z: 8, n: 2 }] }), meState: players[0] }, 'pesadelo');
    expect(a).toEqual([{ kind: 'dreamer', x: 1, y: 0, z: 2 }, { kind: 'dreamer', x: 9, y: 0, z: 9 }]);
  });
  it('no world yet: nothing', () => {
    expect(aurasFor({ players: [], world: null, meState: null }, 'sonhador')).toEqual([]);
  });
});

describe('pesAnim', () => {
  it('each attack state has its pose', () => {
    expect(pesAnim({ attack: 'segurando', stun: 0, breaking: false, power: FREE }, false, false)).toBe('windup');
    expect(pesAnim({ attack: 'investida', stun: 0, breaking: false, power: FREE }, true, true)).toBe('chase');
    expect(pesAnim({ attack: 'golpe', stun: 0, breaking: false, power: FREE }, false, false)).toBe('dropping');
    expect(pesAnim({ attack: 'pausa', stun: 0, breaking: false, power: FREE }, false, false)).toBe('recover');
  });
  it('stunned and breaking win over the attack', () => {
    expect(pesAnim({ attack: 'pronto', stun: 1, breaking: false, power: FREE }, true, false)).toBe('stunned');
    expect(pesAnim({ attack: 'pronto', stun: 0, breaking: true, power: FREE }, false, false)).toBe('breaking');
  });
  it('ready: walking, running or standing', () => {
    expect(pesAnim({ attack: 'pronto', stun: 0, breaking: false, power: FREE }, true, false)).toBe('patrol');
    expect(pesAnim({ attack: 'pronto', stun: 0, breaking: false, power: FREE }, true, true)).toBe('chase');
    expect(pesAnim({ attack: 'pronto', stun: 0, breaking: false, power: FREE }, false, false)).toBe('wait');
    expect(pesAnim(undefined, false, false)).toBe('wait');
  });
});

describe('scratchAlpha', () => {
  it('fades from 1 to 0 over the scratch life', () => {
    expect(scratchAlpha(0)).toBe(1);
    expect(scratchAlpha(SCRATCH_LIFE / 2)).toBeCloseTo(0.5);
    expect(scratchAlpha(SCRATCH_LIFE)).toBe(0);
    expect(scratchAlpha(SCRATCH_LIFE + 3)).toBe(0);
  });
});
