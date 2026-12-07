import { describe, it, expect } from 'vitest';
import { buildMap } from '../sim/map';
import { noInput, type Input } from '../sim/game';
import { Match } from '../sim/match';
import { lane } from '../sim/testLane';
import { Predictor } from './predict';

const inputs: Input[] = Array.from({ length: 30 }, (_, i) => ({ ...noInput(), mz: 1, mx: Math.sin(i * 0.3) * 0.5, yaw: i * 0.004, run: i > 15 }));
const me = (mt: Match) => mt.snap().players.find((p) => p.id === 'h')!;

describe('Predictor', () => {
  it('after reconcile the predicted body equals the host body once the host has the same inputs', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g', side: 'pesadelo' }]);
    const at = lane(mt.map), hb = mt.players.get('h')!.body;
    hb.x = at.x; hb.z = at.z; hb.y = 0;
    // the guest starts a little off (a wrong guess the host corrects)
    const pr = new Predictor(buildMap(7), { ...hb, z: hb.z - 0.3 });
    inputs.forEach((i, k) => pr.input(k + 1, i));
    mt.push('h', 20, inputs.slice(0, 20));
    for (let k = 0; k < 20; k++) mt.step();
    const old = me(mt);
    pr.reconcile(old);
    mt.push('h', 30, inputs.slice(20));
    for (let k = 0; k < 10; k++) mt.step();
    for (const f of ['x', 'y', 'z', 'yaw'] as const) expect(Math.abs(pr.body[f] - hb[f])).toBeLessThan(1e-6);
  });
  it('an old snap (smaller ack) is ignored', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g', side: 'pesadelo' }]);
    const at = lane(mt.map), hb = mt.players.get('h')!.body;
    hb.x = at.x; hb.z = at.z; hb.y = 0;
    const pr = new Predictor(buildMap(7), { ...hb });
    inputs.forEach((i, k) => pr.input(k + 1, i));
    mt.push('h', 10, inputs.slice(0, 10)); for (let k = 0; k < 10; k++) mt.step();
    const s10 = { ...me(mt), x: me(mt).x + 5 };
    mt.push('h', 20, inputs.slice(10, 20)); for (let k = 0; k < 10; k++) mt.step();
    pr.reconcile(me(mt));
    const before = { ...pr.body };
    pr.reconcile(s10);
    expect(pr.body).toEqual(before);
  });
});
