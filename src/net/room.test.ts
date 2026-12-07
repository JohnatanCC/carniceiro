import { describe, it, expect } from 'vitest';
import { toggleKind } from './room';
import { sonDe } from '../sim/sonhadores';
import { newRoom, addMember, removeMember, toggleSide, setReady, setSettings, valid, tick, resolveSize, resolveKeys, addBot, removeBot, type RoomState } from './room';

const ok = (r: RoomState | string): RoomState => { if (typeof r === 'string') throw new Error(r); return r; };
/** host 'h' + guests g1..gn */
const room = (n: number) => { let s = newRoom('K7Q2', 'h', 'Ana'); for (let i = 1; i <= n; i++) s = ok(addMember(s, `g${i}`, `G${i}`)); return s; };
const side = (s: RoomState, id: string) => s.members.find((m) => m.id === id)!.side;
const allReady = (s: RoomState) => s.members.reduce((acc, m) => setReady(acc, m.id, true), s);

describe('room rules', () => {
  it('a new room: the host is a dreamer, not ready, settings dynamic', () => {
    const s = newRoom('K7Q2', 'h', 'Ana');
    expect(s.members).toEqual([{ id: 'h', name: 'Ana', side: 'sonhador', ready: false }]);
    expect(s.settings).toEqual({ size: 'dinamico', keys: 'dinamico', friendlyFire: true, enemies: true, dificuldade: 'normal' });
    expect(s.countdown).toBeNull();
  });
  it('the 5th to join is a nightmare; the 7th is turned away', () => {
    const s = room(4);
    expect(side(s, 'g4')).toBe('pesadelo');
    const s6 = ok(addMember(s, 'g5', 'G5'));
    expect(side(s6, 'g5')).toBe('pesadelo');
    expect(addMember(s6, 'g6', 'G6')).toBe('Sala cheia');
  });
  it('changing side is refused when that side is full, and unreadies everyone when allowed', () => {
    let s = allReady(room(2));
    s = ok(toggleSide(s, 'g1'));
    expect(side(s, 'g1')).toBe('pesadelo');
    expect(s.members.every((m) => !m.ready)).toBe(true);
    s = ok(toggleSide(s, 'g2'));
    expect(toggleSide(s, 'h')).toBe('Já há 2 pesadelos');
    const four = room(4); // h,g1,g2,g3 dreamers, g4 nightmare
    expect(toggleSide(four, 'g4')).toBe('Já há 4 sonhadores');
  });
  it('only the host changes settings; keys 1..12; a change unreadies everyone', () => {
    const s = allReady(room(1));
    expect(setSettings(s, 'g1', { size: 'grande' })).toBe('Só quem criou a sala muda isso');
    expect(setSettings(s, 'h', { keys: 0 })).toBe('Chaves: de 1 a 12');
    expect(setSettings(s, 'h', { keys: 13 })).toBe('Chaves: de 1 a 12');
    const t = ok(setSettings(s, 'h', { size: 'grande', keys: 5, friendlyFire: true, enemies: false, dificuldade: 'pesadelo' }));
    expect(t.settings).toEqual({ size: 'grande', keys: 5, friendlyFire: true, enemies: false, dificuldade: 'pesadelo' });
    expect(t.members.every((m) => !m.ready)).toBe(true);
  });
  it('valid: 1–2 nightmares and 1–4 dreamers', () => {
    const s = room(1);
    expect(valid(s)).toBe(false); // two dreamers, no nightmare
    const t = ok(toggleSide(s, 'g1'));
    expect(valid(t)).toBe(true);
    expect(valid({ ...t, members: t.members.map((m) => ({ ...m, side: 'pesadelo' as const })) })).toBe(false);
  });
  it('countdown: 3 s with everyone ready, cancelled by an unready', () => {
    let s = allReady(ok(toggleSide(room(1), 'g1')));
    let r = tick(s, 0.1); s = r.s;
    expect(s.countdown).toBeCloseTo(3 - 0.1); expect(r.start).toBe(false);
    for (let i = 0; i < 28; i++) { r = tick(s, 0.1); s = r.s; }
    expect(r.start).toBe(false);
    s = setReady(s, 'h', false);
    expect(s.countdown).toBeNull();
    s = setReady(s, 'h', true);
    for (let i = 0; i < 31; i++) { r = tick(s, 0.1); s = r.s; if (r.start) break; }
    expect(r.start).toBe(true);
  });
  it('someone leaving cancels the countdown and frees the slot', () => {
    let s = allReady(ok(toggleSide(room(2), 'g1')));
    s = tick(s, 0.5).s;
    s = removeMember(s, 'g2');
    expect(s.countdown).toBeNull();
    expect(s.members.map((m) => m.id)).toEqual(['h', 'g1']);
  });
  it('dynamic size and keys follow the dreamers', () => {
    const d = { size: 'dinamico', keys: 'dinamico', friendlyFire: true, enemies: true, dificuldade: 'normal' } as const;
    expect([1, 2, 3, 4].map((n) => resolveSize(d, n))).toEqual(['pequeno', 'medio', 'medio', 'grande']);
    expect(resolveSize({ size: 'pequeno', keys: 3, friendlyFire: true, enemies: true, dificuldade: 'normal' }, 4)).toBe('pequeno');
    expect([1, 2, 3, 4].map((n) => resolveKeys(d, n))).toEqual([3, 4, 5, 6]);
    expect(resolveKeys({ size: 'grande', keys: 9, friendlyFire: true, enemies: true, dificuldade: 'normal' }, 2)).toBe(9);
  });
});

describe('fogo amigo', () => {
  it('friendly fire defaults on and only the host changes it', () => {
    const s = room(1);
    expect(s.settings.friendlyFire).toBe(true);
    expect(setSettings(s, 'g1', { friendlyFire: false })).toBe('Só quem criou a sala muda isso');
    expect(ok(setSettings(s, 'h', { friendlyFire: false })).settings.friendlyFire).toBe(false);
  });
});

describe('sala: qual pesadelo', () => {
  it('um pesadelo escolhe entre o Carniceiro e o Zelador; trocar tira o pronto de todos', () => {
    let s = newRoom('ABCD', 'h', 'Host'); s = addMember(s, 'g1', 'G1') as RoomState; s = toggleSide(s, 'g1') as RoomState;
    expect(s.members.find((m) => m.id === 'g1')!.kind ?? 'carniceiro').toBe('carniceiro');
    s = setReady(s, 'h', true); s = toggleKind(s, 'g1');
    expect(s.members.find((m) => m.id === 'g1')!.kind).toBe('zelador'); expect(s.members.every((m) => !m.ready)).toBe(true);
    s = toggleKind(s, 'g1'); expect(s.members.find((m) => m.id === 'g1')!.kind).toBe('carniceiro');
  });
  it('um sonhador escolhe quem é: começa pelo lugar (Denis, Bianca…) e troca na ordem, sem pesadelo', () => {
    let s = newRoom('ABCD', 'h', 'Host'); s = addMember(s, 'g1', 'G1') as RoomState;
    expect(sonDe(s.members, 'h')).toBe('denis'); expect(sonDe(s.members, 'g1')).toBe('bianca');
    s = setReady(s, 'g1', true); s = toggleKind(s, 'h');
    expect(sonDe(s.members, 'h')).toBe('bianca'); expect(s.members.every((m) => !m.ready)).toBe(true);
    expect(s.members.find((m) => m.id === 'h')!.kind).toBeUndefined();
    s = toggleKind(s, 'h'); s = toggleKind(s, 'h'); s = toggleKind(s, 'h'); expect(sonDe(s.members, 'h')).toBe('denis');
  });
});

describe('sala: bots', () => {
  const base = () => ({ ...newRoom('ABCD', 'h', 'Host') });
  it('the host adds a nightmare bot: always ready, marked as a bot, with its own name', () => {
    const s = addBot(base(), 'h', 'pesadelo') as RoomState;
    const b = s.members.find((m) => m.bot)!;
    expect(b.side).toBe('pesadelo'); expect(b.ready).toBe(true); expect(b.name).toMatch(/BOT/); expect(b.id).toMatch(/^bot:/);
    const s2 = addBot(s, 'h', 'pesadelo') as RoomState;
    expect(new Set(s2.members.map((m) => m.id)).size).toBe(3);
    expect(addBot(s2, 'h', 'pesadelo')).toBe('Já há 2 pesadelos');
  });
  it('only the host adds or takes out bots; a person cannot be taken out as a bot', () => {
    expect(addBot(base(), 'g1', 'pesadelo')).toBe('Só quem criou a sala muda isso');
    const s = addBot(base(), 'h', 'pesadelo') as RoomState, id = s.members.find((m) => m.bot)!.id;
    expect(removeBot(s, 'g1', id)).toBe('Só quem criou a sala muda isso');
    expect((removeBot(s, 'h', id) as RoomState).members).toHaveLength(1);
    expect(removeBot(s, 'h', 'h')).toBe(s);
  });
  it('a bot stays ready when the room asks everyone to ready again', () => {
    const s = addBot(base(), 'h', 'pesadelo') as RoomState;
    const after = setSettings(s, 'h', { enemies: false }) as RoomState;
    expect(after.members.find((m) => m.bot)!.ready).toBe(true);
  });
});
