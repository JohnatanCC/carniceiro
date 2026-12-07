import { describe, it, expect } from 'vitest';
import { teamRows, keysText, exitText, resultText, followSkill, powerHud, hideText, wireHud } from './matchHud';
import type { SnapPlayer, Doors, Result } from './sim/match';

const son = (id: string, life: string, extra: Partial<NonNullable<SnapPlayer['son']>> = {}): SnapPlayer => ({
  id, side: 'sonhador', x: 0, y: 0, z: 0, yaw: 0, moving: false, running: false, sneaking: false, vault: null, ack: 0,
  speedMul: 1, frozen: false, forward: false, prompt: null,
  son: { hp: 4, chances: 3, life, respawn: 0, keys: 0, medkit: 0, loaded: 2, reserve: 10, reloading: 0, action: null, skill: null, aura: false, corpse: null, hide: null, caught: false, ...extra } as SnapPlayer['son'],
});
const members = [
  { id: 'a', name: 'Ana', side: 'sonhador' as const, ready: true },
  { id: 'b', name: 'Bia', side: 'sonhador' as const, ready: true },
  { id: 'c', name: 'Caio', side: 'sonhador' as const, ready: true },
  { id: 'p', name: 'Pedro', side: 'pesadelo' as const, ready: true },
];
const doors = (d: Partial<Doors> = {}): Doors => ({ keys: 2, need: 6, open: false, timer: null, spikes: false, ...d });

describe('teamRows', () => {
  it('one row per dreamer of the match, in the members order, with the state', () => {
    const rows = teamRows([son('b', 'morto', { hp: 0, chances: 2, respawn: 17.2 }), son('a', 'vivo', { hp: 3 })], members);
    expect(rows).toEqual([
      { id: 'a', name: 'Ana', icon: 'vivo', hp: 3, chances: 3, respawn: null },
      { id: 'b', name: 'Bia', icon: 'morto', hp: 0, chances: 2, respawn: 18 },
      { id: 'c', name: 'Caio', icon: 'saiu', hp: 0, chances: 0, respawn: null },
    ]);
  });
  it('out and escaped keep their icon, without a countdown', () => {
    const rows = teamRows([son('a', 'fora', { chances: 0 }), son('b', 'fugiu'), son('c', 'vivo')], members);
    expect(rows.map((r) => [r.icon, r.respawn])).toEqual([['fora', null], ['fugiu', null], ['vivo', null]]);
  });
});

describe('keysText and exitText', () => {
  it('keys put in of keys needed', () => { expect(keysText(doors())).toBe('CHAVES 2 / 6'); });
  it('nothing before the doors open', () => { expect(exitText(doors())).toBeNull(); });
  it('the time left as m:ss while open', () => {
    expect(exitText(doors({ open: true, timer: 161.3 }))).toBe('SAÍDA ABERTA 2:42');
    expect(exitText(doors({ open: true, timer: 9 }))).toBe('SAÍDA ABERTA 0:09');
  });
  it('closed with spikes', () => { expect(exitText(doors({ timer: 0, spikes: true }))).toBe('PORTAS FECHADAS'); });
});

describe('resultText', () => {
  const r: Result = { dreamers: [{ id: 'a', outcome: 'fugiu' }, { id: 'b', outcome: 'caiu' }, { id: 'c', outcome: 'saiu' }], nightmareWins: false, kills: 1 };
  it('a dreamer wins only by escaping', () => {
    expect(resultText(r, 'a', 'sonhador', members).title).toBe('VOCÊ FUGIU');
    expect(resultText(r, 'b', 'sonhador', members).title).toBe('VOCÊ CAIU');
  });
  it('the nightmare wins or loses, nothing in between', () => {
    expect(resultText(r, 'p', 'pesadelo', members).title).toBe('DERROTA');
    expect(resultText({ ...r, nightmareWins: true }, 'p', 'pesadelo', members).title).toBe('VITÓRIA');
  });
  it('a row per dreamer with name and outcome', () => {
    expect(resultText(r, 'p', 'pesadelo', members).rows).toEqual([
      { name: 'Ana', outcome: 'fugiu' }, { name: 'Bia', outcome: 'caiu' }, { name: 'Caio', outcome: 'saiu' },
    ]);
  });
});

describe('followSkill', () => {
  const sk = { phase: 'warn' as const, t: 0, angle: 0, zone: 0.5, len: 0.13, id: 7 };
  it('starts a local needle for a new check', () => {
    const f = followSkill(null, sk, 0.016, false);
    expect(f.local?.id).toBe(7); expect(f.answer).toBeNull();
  });
  it('a press in the zone answers good, once', () => {
    let local = followSkill(null, sk, 0.6, false).local; // warning over
    local = followSkill(local, sk, 0.55, false).local; // needle at 0.5
    const f = followSkill(local, sk, 0.016, true);
    expect(f.answer).toEqual({ id: 7, ok: true }); expect(f.local?.done).toBe(true);
    expect(followSkill(f.local, sk, 0.016, true).answer).toBeNull();
  });
  it('the check gone: no needle', () => {
    expect(followSkill(followSkill(null, sk, 0.1, false).local, null, 0.016, false).local).toBeNull();
  });
});

describe('the power on the HUD', () => {
  const P = (mode: 'livre' | 'armario' | 'teleporte' | 'saindo', cooldown = 0) => ({ attack: 'pronto' as const, stun: 0, breaking: false, power: { mode, locker: 3, t: 0, cooldown, stealth: 0 } });
  it('ready: the full bar, the locker view, and the click while aiming', () => {
    expect(powerHud(P('livre'), false)).toEqual({ bar: 1, hints: ['[BOTÃO DIREITO] armários'] });
    expect(powerHud(P('livre'), true).hints).toEqual(['[BOTÃO DIREITO] armários', '[CLIQUE] teleportar']);
  });
  it('recharging: the bar fills, no hints', () => { expect(powerHud(P('livre', 9), true)).toEqual({ bar: 0.25, hints: [] }); });
  it('in a locker: another locker or out with Space', () => {
    expect(powerHud(P('armario'), false).hints).toEqual(['[BOTÃO DIREITO] armários', '[ESPAÇO] sair do armário']);
    expect(powerHud(P('armario'), true).hints).toContain('[CLIQUE] teleportar');
  });
  it('while teleporting or getting out: nothing to do', () => { expect(powerHud(P('teleporte'), true).hints).toEqual([]); expect(powerHud(P('saindo'), true).hints).toEqual([]); });
  it('no nightmare: an empty bar', () => { expect(powerHud(undefined, false)).toEqual({ bar: 0, hints: [] }); });
});
describe('hideText', () => {
  it('hidden, exposed, or not in a locker', () => {
    expect(hideText({ hide: { mode: 'dentro', locker: 1, exposed: false } })).toBe('Escondido · [E] sair');
    expect(hideText({ hide: { mode: 'entrando', locker: 1, exposed: false } })).toBe('Escondido · [E] sair');
    expect(hideText({ hide: { mode: 'dentro', locker: 1, exposed: true } })).toBe('EXPOSTO · [E] sair');
    expect(hideText({ hide: { mode: 'saindo', locker: 1, exposed: false } })).toBeNull();
    expect(hideText({ hide: null })).toBeNull();
  });
});

describe('wireHud (o Zelador)', () => {
  const W = (o: Partial<{ down: boolean; charges: number; gap: number; recharge: number }> = {}) => ({ down: false, charges: 2, gap: 0, recharge: 0, ...o });
  it('blade up: how to put it down, both charges, the bar full', () => {
    expect(wireHud(W())).toEqual({ charges: 2, max: 2, bar: 1, hints: ['[BOTÃO DIREITO] espada no chão'] });
  });
  it('blade down and ready: the click', () => { expect(wireHud(W({ down: true })).hints).toEqual(['[CLIQUE] rajada farpada']); });
  it('between two bursts: the wait, in seconds', () => {
    const h = wireHud(W({ down: true, charges: 1, gap: 2.4, recharge: 2 }));
    expect(h.hints).toEqual(['aguarde 3s']); expect(h.charges).toBe(1); expect(h.bar).toBeCloseTo(0.25);
  });
  it('no charge left: says so, and the bar shows the one coming back', () => {
    const h = wireHud(W({ down: true, charges: 0, recharge: 6 }));
    expect(h.hints).toEqual(['sem cargas']); expect(h.bar).toBeCloseTo(0.75);
  });
  it('no Zelador: nothing', () => { expect(wireHud(undefined)).toEqual({ charges: 0, max: 2, bar: 0, hints: [] }); });
});
