import { describe, it, expect } from 'vitest';
import { spectateTarget, aurasFor, pesAnim, scratchAlpha, aimLocker, lockerMarks, quemMatou, ABATE_SECS, ABATE_GOLPES, abateGolpeando, golpesAbate, olharAbate } from './matchLook';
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
  searched: '', loot: '', pallets: '', lockers: '', dropped: [], doors: { keys: 0, need: 3, open: false, timer: null, spikes: false }, alerts: [], scratches: [], twisted: [], hands: [], result: null, ...w,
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

describe('the locker view', () => {
  const L = (id: number, cx: number, cz: number, level = 0) => ({ id, level, cx, cz, dx: 0, dz: 1 });
  const lockers = [L(0, 10, 0), L(1, 0, -10), L(2, 0, -20, 1)];
  const eye = { x: 0.5, y: 1.6, z: 0.5 };
  it('aims at the locker nearest the centre of the view, within ~8 degrees, any floor and distance', () => {
    expect(aimLocker(eye, { x: 0, y: 0, z: -1 }, lockers)).toBe(1);
    expect(aimLocker(eye, { x: 1, y: 0, z: 0 }, lockers)).toBe(0);
    const up = Math.atan2(3 - 0.6, 20); // the one upstairs, further along
    expect(aimLocker(eye, { x: 0, y: Math.sin(up), z: -Math.cos(up) }, lockers)).toBe(2);
    expect(aimLocker(eye, { x: Math.sin(0.3), y: 0, z: -Math.cos(0.3) }, lockers)).toBe(-1);
  });
  it('each locker marked free, locked or exposed, and the aimed one', () => {
    const p = son('a', 'vivo', { hide: { mode: 'dentro', locker: 1, exposed: true } });
    const q = son('b', 'vivo', { hide: { mode: 'dentro', locker: 0, exposed: false } });
    const m = lockerMarks(lockers, [p, q], world({ lockers: '002' }), 0);
    expect(m.map((x) => x.kind)).toEqual(['livre', 'exposto', 'livre']);
    expect(m.map((x) => x.aimed)).toEqual([true, false, false]);
    expect(lockerMarks(lockers, [], world({ lockers: '100' }), -1)[0].kind).toBe('trancado');
    expect(m[1]).toMatchObject({ x: 0.5, z: -9.5, y: 0 });
  });
});
describe('pesAnim with the power', () => {
  const P = (mode: 'teleporte' | 'armario' | 'saindo' | 'matando' | 'abrindo') => ({ attack: 'pronto' as const, stun: 0, breaking: false, power: { ...FREE, mode } });
  it('gone in the locker while teleporting, waiting or getting out; the blows in the capture', () => {
    for (const m of ['teleporte', 'armario', 'saindo'] as const) expect(pesAnim(P(m), false, false)).toBe('inLocker');
    expect(pesAnim(P('matando'), false, false)).toBe('dropping');
    expect(pesAnim(P('abrindo'), false, false)).toBe('search');
  });
});

describe('o abate na tela do pesadelo', () => {
  it('os golpes caem dentro do abate, cada um uma vez, por mais que os quadros pulem', () => {
    for (const g of ABATE_GOLPES) expect(g).toBeLessThan(ABATE_SECS - 0.5);
    let n = 0; for (let t = 0; t < ABATE_SECS; t += 1 / 60) n += golpesAbate(t, t + 1 / 60);
    expect(n).toBe(ABATE_GOLPES.length);
    expect(golpesAbate(0, ABATE_SECS)).toBe(ABATE_GOLPES.length);
    expect(abateGolpeando(ABATE_GOLPES[1] + 0.05)).toBe(true); expect(abateGolpeando(ABATE_GOLPES[1] - 0.05)).toBe(false); expect(abateGolpeando(ABATE_SECS)).toBe(false);
  });
  it('a vista vai para o corpo, para baixo', () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    const ahead = olharAbate(eye, { x: 0, y: 0, z: -1.5 }); expect(ahead.yaw).toBeCloseTo(0, 5); expect(ahead.pitch).toBeLessThan(-0.3);
    const right = olharAbate(eye, { x: 1.5, y: 0, z: 0 }); expect(right.yaw).toBeCloseTo(-Math.PI / 2, 5);
    expect(Number.isFinite(olharAbate(eye, { x: 0, y: 0, z: 0 }).pitch)).toBe(true);
  });
});

describe('quemMatou: a cena de morte de quem caiu', () => {
  const at = (p: SnapPlayer, x: number, z: number, extra: Partial<SnapPlayer> = {}): SnapPlayer => ({ ...p, x, z, ...extra });
  const zel = (id: string) => { const p = pes(id); return { ...p, pes: { ...p.pes!, kind: 'zelador' as const } }; };
  it('o pesadelo ao alcance (2,5 m) de onde o sonhador caiu, o mais perto', () => {
    expect(quemMatou({ x: 0, y: 0, z: 0 }, [son('s', 'morto'), at(pes('a'), 2, 0), at(pes('b'), 1, 0)])).toEqual({ id: 'b', kind: 'carniceiro' });
    expect(quemMatou({ x: 0, y: 0, z: 0 }, [at(zel('z'), 0, 1.5)])).toEqual({ id: 'z', kind: 'zelador' });
  });
  it('ninguém ao alcance, noutro andar, ou no poder (armário, teleporte, matando no armário): queda simples', () => {
    expect(quemMatou({ x: 0, y: 0, z: 0 }, [at(pes('a'), 4, 0)])).toBeNull();
    expect(quemMatou({ x: 0, y: 0, z: 0 }, [at(pes('a'), 1, 0, { y: 3 })])).toBeNull();
    for (const mode of ['armario', 'teleporte', 'matando'] as const) {
      const p = at(pes('a'), 1, 0); p.pes = { ...p.pes!, power: { ...FREE, mode } };
      expect(quemMatou({ x: 0, y: 0, z: 0 }, [p])).toBeNull();
    }
  });
});
