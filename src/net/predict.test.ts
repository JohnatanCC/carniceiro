import { describe, it, expect } from 'vitest';
import { buildMap } from '../sim/map';
import { noInput, type Input } from '../sim/game';
import { Match } from '../sim/match';
import { lane } from '../sim/testLane';
import { Predictor } from './predict';
/** the host gets inputs a..b (1-based seq) one per step, as they arrive over the network */
const feed = (mt: Match, a: number, b: number) => { for (let k = a; k <= b; k++) { mt.push('h', k, [inputs[k - 1]]); mt.step(); } };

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
    feed(mt, 1, 20);
    const old = me(mt);
    pr.reconcile(old);
    feed(mt, 21, 30);
    for (const f of ['x', 'y', 'z', 'yaw'] as const) expect(Math.abs(pr.body[f] - hb[f])).toBeLessThan(1e-6);
  });
  it('an old snap (smaller ack) is ignored', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g', side: 'pesadelo' }]);
    const at = lane(mt.map), hb = mt.players.get('h')!.body;
    hb.x = at.x; hb.z = at.z; hb.y = 0;
    const pr = new Predictor(buildMap(7), { ...hb });
    inputs.forEach((i, k) => pr.input(k + 1, i));
    feed(mt, 1, 10);
    const s10 = { ...me(mt), x: me(mt).x + 5 };
    feed(mt, 11, 20);
    pr.reconcile(me(mt));
    const before = { ...pr.body };
    pr.reconcile(s10);
    expect(pr.body).toEqual(before);
  });
});

describe('Predictor mods', () => {
  it('prediction uses the speed and freeze the host reports', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g', side: 'pesadelo' }]);
    const at = lane(mt.map), hb = mt.players.get('h')!.body;
    hb.x = at.x; hb.z = at.z; hb.y = 0; hb.yaw = 0;
    const pr = new Predictor(buildMap(7), { ...hb });
    pr.reconcile({ ...me(mt), ack: 1, frozen: true });
    const z0 = pr.body.z;
    pr.input(2, { ...noInput(), mz: 1 });
    expect(pr.body.z).toBe(z0);
    pr.reconcile({ ...me(mt), ack: 2, frozen: false, speedMul: 1.5 });
    const z1 = pr.body.z;
    pr.input(3, { ...noInput(), mz: 1 });
    expect(z1 - pr.body.z).toBeCloseTo(4.6 * 1.5 / 60, 4);
  });
});

describe('Predictor in a locker', () => {
  it('a guest hiding stays still on its own screen', () => {
    const mt = new Match(7, [{ id: 'h', side: 'sonhador' }, { id: 'g', side: 'pesadelo' }]);
    const at = lane(mt.map), hb = mt.players.get('h')!.body;
    hb.x = at.x; hb.z = at.z; hb.y = 0; hb.yaw = 0;
    mt.players.get('h')!.son!.hide = { mode: 'dentro', locker: 0, t: 0, hidden: 0 };
    const pr = new Predictor(buildMap(7), { ...hb });
    const s = me(mt);
    expect(s.son!.hide).toEqual({ mode: 'dentro', locker: 0, exposed: false });
    pr.reconcile({ ...s, ack: 1 });
    const z0 = pr.body.z;
    pr.input(2, { ...noInput(), mz: 1 }); pr.input(3, { ...noInput(), mz: 1 });
    expect(pr.body.z).toBe(z0);
  });
});
