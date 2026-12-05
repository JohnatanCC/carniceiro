import { describe, expect, it } from 'vitest';
import { LockerTease, TEASE_MAX } from './menuLocker';
import { rng } from '../sim/rng';

const DT = 1 / 60;
function play(secs: number, seed = 3) {
  const lt = new LockerTease(rng(seed)), out: { door: number; reveal: number; phase: string }[] = [];
  for (let t = 0; t < secs; t += DT) { lt.update(DT); out.push({ door: lt.door, reveal: lt.reveal, phase: lt.phase }); }
  return out;
}
const opens = (o: { phase: string }[]) => o.filter((v, i) => i > 0 && v.phase === 'creak' && o[i - 1].phase === 'closed').length;

describe('LockerTease (armário do menu)', () => {
  it('stays shut for the first seconds, then opens for the first time soon after', () => {
    const o = play(12), first = o.findIndex((v) => v.door > 0.01) * DT;
    expect(first).toBeGreaterThan(4); expect(first).toBeLessThan(10);
  });

  it('opens only now and then: shut most of the time', () => {
    const o = play(300);
    expect(opens(o)).toBeGreaterThanOrEqual(8); expect(opens(o)).toBeLessThanOrEqual(18);
    expect(o.filter((v) => v.phase === 'closed').length / o.length).toBeGreaterThan(0.6);
  });

  it('opens just a crack and the door never jumps', () => {
    const o = play(200);
    expect(Math.max(...o.map((v) => v.door))).toBeLessThanOrEqual(TEASE_MAX + 1e-9);
    for (let i = 1; i < o.length; i++) expect(Math.abs(o[i].door - o[i - 1].door)).toBeLessThan(0.07);
  });

  it('he only shows while the door is open, and fades in slowly', () => {
    const o = play(200);
    for (const v of o) if (v.reveal > 0.02) expect(v.door).toBeGreaterThan(0.15);
    for (let i = 1; i < o.length; i++) expect(o[i].reveal - o[i - 1].reveal).toBeLessThan(0.03);
    expect(Math.max(...o.map((v) => v.reveal))).toBeGreaterThan(0.8);
  });

  it('peek() opens it right away', () => {
    const lt = new LockerTease(rng(1)); lt.peek(); lt.update(DT); lt.update(DT);
    expect(lt.phase).toBe('creak');
  });
});
