import { describe, it, expect } from 'vitest';
import { SignalRooms, CODE_CHARS, type SigOut } from './rooms';

const setup = () => {
  const out = new Map<string, SigOut[]>();
  const rooms = new SignalRooms((conn, m) => { if (!out.has(conn)) out.set(conn, []); out.get(conn)!.push(m); });
  const last = (c: string) => { const a = out.get(c); return a?.[a.length - 1]; };
  const open = (...cs: string[]) => cs.forEach((c) => rooms.open(c));
  const create = (c: string) => { rooms.message(c, { t: 'create' }); return (last(c) as { code: string }).code; };
  return { rooms, out, last, open, create };
};

describe('SignalRooms', () => {
  it('create gives a 4-char code from the alphabet, different each time', () => {
    const { open, create, last } = setup();
    open('a', 'b');
    const c1 = create('a'), c2 = create('b');
    expect(c1).toHaveLength(4); expect([...c1].every((ch) => CODE_CHARS.includes(ch))).toBe(true);
    expect(c1).not.toBe(c2);
    expect(last('a')).toEqual({ t: 'created', code: c1, id: 'a' });
  });
  it('join: the guest learns the host, the host learns the guest; lowercase works', () => {
    const { rooms, open, create, last } = setup();
    open('h', 'g');
    const code = create('h');
    rooms.message('g', { t: 'join', code: code.toLowerCase() });
    expect(last('g')).toEqual({ t: 'joined', code, id: 'g', host: 'h' });
    expect(last('h')).toEqual({ t: 'peer', id: 'g' });
  });
  it('join errors: unknown code, full room, started match', () => {
    const { rooms, open, create, last } = setup();
    open('h', 'x');
    rooms.message('x', { t: 'join', code: 'ZZZZ' });
    expect(last('x')).toEqual({ t: 'erro', msg: 'Sala não encontrada' });
    const code = create('h');
    for (let i = 0; i < 5; i++) { open(`g${i}`); rooms.message(`g${i}`, { t: 'join', code }); }
    open('late'); rooms.message('late', { t: 'join', code });
    expect(last('late')).toEqual({ t: 'erro', msg: 'Sala cheia' });
    const { rooms: r2, open: o2, create: c2, last: l2 } = setup();
    o2('h', 'g'); const code2 = c2('h');
    r2.message('h', { t: 'start' });
    r2.message('g', { t: 'join', code: code2 });
    expect(l2('g')).toEqual({ t: 'erro', msg: 'A partida já começou' });
    // back in the room after the match: the code lets people in again
    r2.message('h', { t: 'reopen' });
    r2.message('g', { t: 'join', code: code2 });
    expect(l2('g')).toMatchObject({ t: 'joined', code: code2 });
  });
  it('signal is relayed only inside the same room', () => {
    const { rooms, out, open, create, last } = setup();
    open('h', 'g', 'o', 'p');
    const code = create('h'); create('o');
    rooms.message('g', { t: 'join', code });
    rooms.message('g', { t: 'signal', to: 'h', data: { sdp: 1 } });
    expect(last('h')).toEqual({ t: 'signal', from: 'g', data: { sdp: 1 } });
    const before = out.get('o')!.length;
    rooms.message('g', { t: 'signal', to: 'o', data: 2 });
    rooms.message('p', { t: 'signal', to: 'h', data: 3 });
    expect(out.get('o')!.length).toBe(before);
    expect(last('h')).toEqual({ t: 'signal', from: 'g', data: { sdp: 1 } });
  });
  it('a guest leaving tells the host; the host leaving closes the room for all', () => {
    const { rooms, open, create, last } = setup();
    open('h', 'g1', 'g2', 'x');
    const code = create('h');
    rooms.message('g1', { t: 'join', code }); rooms.message('g2', { t: 'join', code });
    rooms.close('g1');
    expect(last('h')).toEqual({ t: 'left', id: 'g1' });
    rooms.close('h');
    expect(last('g2')).toEqual({ t: 'closed' });
    rooms.message('x', { t: 'join', code });
    expect(last('x')).toEqual({ t: 'erro', msg: 'Sala não encontrada' });
  });
});
