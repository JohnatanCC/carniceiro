import { describe, expect, it } from 'vitest';
import { heartbeat, ScreenFx, type FxSignals } from './screenFx';

const S = (o: Partial<FxSignals> = {}): FxSignals => ({ hp: 4, maxHp: 4, tension: 0, dead: false, held: false, ...o });
const DT = 1 / 60;
function run(fx: ScreenFx, secs: number, s: FxSignals) { const out = []; for (let t = 0; t < secs; t += DT) out.push({ ...fx.update(DT, s) }); return out; }

describe('heartbeat', () => {
  it('stays in 0..1 and beats twice (lub-dub) per period', () => {
    const v = Array.from({ length: 1000 }, (_, i) => heartbeat(i / 1000));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThanOrEqual(1);
    let peaks = 0;
    for (let i = 1; i < v.length - 1; i++) if (v[i] > 0.3 && v[i] > v[i - 1] && v[i] >= v[i + 1]) peaks++;
    expect(peaks).toBe(2);
  });
});

describe('ScreenFx', () => {
  it('is calm and clean at full health with no threat', () => {
    const o = run(new ScreenFx(), 2, S()).slice(-1)[0];
    expect(o.blood).toBeLessThan(0.02); expect(o.aberration).toBeLessThan(0.001); expect(o.desat).toBeLessThan(0.02); expect(o.warp).toBe(0);
  });

  it('flashes blood and colour fringing on a hit, gone after two seconds at full health', () => {
    const fx = new ScreenFx(); run(fx, 0.5, S()); fx.hit();
    const after = run(fx, 2.5, S());
    expect(Math.max(...after.slice(0, 10).map((o) => o.blood))).toBeGreaterThan(0.6);
    expect(Math.max(...after.slice(0, 10).map((o) => o.aberration))).toBeGreaterThan(0.006);
    expect(after.slice(-1)[0].blood).toBeLessThan(0.05);
  });

  it('pulses the blood with the heartbeat when badly hurt', () => {
    const b = run(new ScreenFx(), 4, S({ hp: 1 })).slice(60).map((o) => o.blood);
    expect(Math.max(...b) - Math.min(...b)).toBeGreaterThan(0.15);
    expect(Math.min(...b)).toBeGreaterThan(0.1);
  });

  it('the heart beats faster with fear', () => {
    const beats = (t: number) => { const b = run(new ScreenFx(), 6, S({ hp: 1, tension: t })).map((o) => o.beat); let n = 0; for (let i = 1; i < b.length - 1; i++) if (b[i] > 0.5 && b[i] > b[i - 1] && b[i] >= b[i + 1]) n++; return n; };
    expect(beats(1)).toBeGreaterThan(beats(0) * 1.6);
  });

  it('closes the vignette in and warps the view as the Carniceiro gets near', () => {
    const calm = run(new ScreenFx(), 2, S()).slice(-1)[0], near = run(new ScreenFx(), 2, S({ tension: 1 })).slice(-1)[0];
    expect(near.vignette).toBeGreaterThan(calm.vignette + 0.2);
    expect(near.warp).toBeGreaterThan(0); expect(near.aberration).toBeGreaterThan(calm.aberration);
  });

  it('drains the colour and darkens when the player dies', () => {
    const o = run(new ScreenFx(), 2.5, S({ dead: true, hp: 0 })).slice(-1)[0];
    expect(o.desat).toBeGreaterThan(0.7); expect(o.dark).toBeGreaterThan(0.3);
  });

  it('never jumps between frames as the threat changes', () => {
    const fx = new ScreenFx(); let last = { ...fx.update(DT, S()) };
    for (let i = 0; i < 400; i++) {
      const o = { ...fx.update(DT, S({ tension: i > 100 && i < 250 ? 1 : 0, hp: i > 300 ? 1 : 4 })) };
      expect(Math.abs(o.vignette - last.vignette)).toBeLessThan(0.05);
      expect(Math.abs(o.desat - last.desat)).toBeLessThan(0.05);
      last = o;
    }
  });
  it('na cinemática de morte a cor fica, as bordas fecham aos poucos e o preto só vem no fim (5,4 s)', () => {
    const fx = new ScreenFx(), s = { hp: 0, maxHp: 4, tension: 0, dead: true, held: false }; let v = fx.update(1 / 60, { ...s, kill: 0 }); const v0 = v.vignette;
    for (let t = 0; t < 5.3; t += 1 / 60) { v = fx.update(1 / 60, { ...s, kill: t }); expect(v.dark).toBeLessThan(0.2); expect(v.desat).toBeLessThan(0.5); }
    expect(v.vignette).toBeGreaterThan(v0 + 0.3);
    for (let t = 5.3; t < 5.8; t += 1 / 60) v = fx.update(1 / 60, { ...s, kill: t });
    expect(v.dark).toBeGreaterThan(0.97);
  });
});
