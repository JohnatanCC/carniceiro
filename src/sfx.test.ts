import { describe, it, expect } from 'vitest';
import { SFX, TAKES, gosma, tesoura, baque, golpe, ceifada } from './sfx';

const SR = 44100;
const seeded = (s = 1) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const rms = (d: Float32Array, a = 0, b = d.length) => { let e = 0; for (let i = a; i < b; i++) e += d[i] * d[i]; return Math.sqrt(e / Math.max(1, b - a)); };
/** energy of the sample-to-sample change over the energy: near 0 for a dull sound, up to 4 for a hissy one */
const brilho = (d: Float32Array) => { let e = 0, h = 0; for (let i = 1; i < d.length; i++) { e += d[i] * d[i]; h += (d[i] - d[i - 1]) ** 2; } return h / e; };

describe('sons sintetizados', () => {
  it('todos: finitos, sem estourar, audíveis, começam e terminam em silêncio (sem estalo)', () => {
    for (const [name, make] of Object.entries(SFX)) for (const sr of [44100, 48000]) {
      const d = make(sr, seeded(7));
      expect(d.length, name).toBeGreaterThan(sr * 0.15); expect(d.length, name).toBeLessThan(sr * 1.6);
      let peak = 0; for (const v of d) { expect(Number.isFinite(v), name).toBe(true); peak = Math.max(peak, Math.abs(v)); }
      expect(peak, name).toBeLessThanOrEqual(1); expect(peak, name).toBeGreaterThan(0.3); expect(rms(d), name).toBeGreaterThan(0.02);
      expect(Math.abs(d[0]), name).toBeLessThan(0.02); expect(Math.abs(d[d.length - 1]), name).toBeLessThan(0.02);
      expect(rms(d, d.length - Math.floor(sr * 0.02)), name).toBeLessThan(0.05);
    }
  });
  it('a mesma semente dá o mesmo som; outra semente, outro', () => {
    const a = gosma(SR, seeded(3)), b = gosma(SR, seeded(3)), c = gosma(SR, seeded(4));
    expect([...a.subarray(0, 4000)]).toEqual([...b.subarray(0, 4000)]);
    let diff = 0; for (let i = 0; i < Math.min(a.length, c.length); i++) diff += Math.abs(a[i] - c[i]);
    expect(diff).toBeGreaterThan(10);
  });
  it('o passo gosmento é abafado e curto: bem mais surdo que a tesoura, menos de 0,6 s', () => {
    const g = gosma(SR, seeded(1));
    expect(g.length).toBeLessThan(SR * 0.6); expect(brilho(g)).toBeLessThan(0.08); expect(brilho(tesoura(SR, seeded(1)))).toBeGreaterThan(brilho(g) * 8);
  });
  it('o baque concentra a força no começo e é grave', () => {
    const d = baque(SR, seeded(1)), cut = Math.floor(SR * 0.25);
    expect(rms(d, 0, cut)).toBeGreaterThan(rms(d, cut) * 2); expect(brilho(d)).toBeLessThan(0.1);
  });
  it('a tesoura tem vários cortes separados por quase silêncio', () => {
    const d = tesoura(SR, seeded(1)), win = Math.floor(SR * 0.01); let cortes = 0, alto = false;
    for (let i = 0; i + win <= d.length; i += win) { const r = rms(d, i, i + win); if (!alto && r > 0.12) { alto = true; cortes++; } else if (alto && r < 0.03) alto = false; }
    expect(cortes).toBeGreaterThanOrEqual(4);
  });
  it('a ceifada é um silvo que cresce até o corte (0,35 s) e a lâmina continua soando depois', () => {
    const d = ceifada(SR, seeded(1));
    expect(SFX.ceifada).toBe(ceifada); expect(TAKES.ceifada).toBeGreaterThanOrEqual(2);
    const win = Math.floor(SR * 0.05); let loud = 0, best = 0;
    for (let i = 0; i + win <= d.length; i += win >> 1) { const r = rms(d, i, i + win); if (r > best) { best = r; loud = (i + win / 2) / SR; } }
    expect(d.length).toBeLessThan(SR * 0.8); expect(loud).toBeGreaterThan(0.28); expect(loud).toBeLessThan(0.45);
    expect(rms(d, 0, Math.floor(SR * 0.12))).toBeLessThan(best * 0.2);
    expect(rms(d, Math.floor(SR * 0.45), Math.floor(SR * 0.6))).toBeGreaterThan(0.03);
  });
  it('o Retorcido tem voz própria, de osso e de lâmina: sons secos e metálicos, bem mais claros que a gosma do Carniceiro', () => {
    const g = brilho(gosma(SR, seeded(1)));
    for (const n of ['retAcorda', 'retLevanta', 'retBote', 'retDor', 'retCai', 'retPasso']) {
      expect(SFX[n], n).toBeTypeOf('function'); expect(TAKES[n], n).toBeGreaterThanOrEqual(1);
      expect(brilho(SFX[n](SR, seeded(2))), n).toBeGreaterThan(g * 4);
    }
    expect(TAKES.retPasso).toBeGreaterThanOrEqual(3); expect(SFX.retPasso(SR, seeded(1)).length).toBeLessThan(SR * 0.3);
  });
  it('o Retorcido ferido soa como lâmina atingida: um estalo no começo e o metal soando depois', () => {
    const d = SFX.retDor(SR, seeded(1)); let at = 0; for (let i = 1; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
    expect(at / SR).toBeLessThan(0.05); expect(rms(d, Math.floor(SR * 0.25), Math.floor(SR * 0.4))).toBeGreaterThan(0.03);
  });
  it('o golpe é um ataque seco: o pico vem nos primeiros 40 ms', () => {
    const d = golpe(SR, seeded(1)); let at = 0; for (let i = 1; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
    expect(at / SR).toBeLessThan(0.04);
  });
});

describe('o Zelador', () => {
  it('os laços (respiração, arrasto, música) emendam sem estalo e duram segundos', async () => {
    const { LOOPS } = await import('./sfx');
    expect(Object.keys(LOOPS).sort()).toEqual(['zelArrasto', 'zelResp', 'zelTerror0', 'zelTerror1', 'zelTerror2', 'zelTerror3']);
    for (const [name, make] of Object.entries(LOOPS)) {
      const d = make(22050, seeded(5));
      expect(d.length, name).toBeGreaterThan(22050 * 1.5); expect(d.length, name).toBeLessThan(22050 * 13);
      let peak = 0; for (const v of d) { if (!Number.isFinite(v)) throw new Error(name); peak = Math.max(peak, Math.abs(v)); }
      expect(peak, name).toBeLessThanOrEqual(1); expect(peak, name).toBeGreaterThan(0.3);
      // the last sample runs into the first as any sample runs into the next
      expect(Math.abs(d[0] - d[d.length - 1]), name).toBeLessThan(0.08);
    }
  });
  it('a música aperta: cada trecho é mais forte e mais batido que o anterior', async () => {
    const { LOOPS } = await import('./sfx');
    const r = [0, 1, 2, 3].map((k) => rms(LOOPS['zelTerror' + k](22050, seeded(5))));
    expect(r[1]).toBeGreaterThan(r[0]); expect(r[2]).toBeGreaterThan(r[1]); expect(r[3]).toBeGreaterThan(r[2]);
  });
  it('a respiração é surda: nada de chiado', async () => {
    const { LOOPS } = await import('./sfx');
    expect(brilho(LOOPS.zelResp(SR, seeded(2)))).toBeLessThan(0.1);
  });
  it('tem os sons do arame e da rajada', () => {
    for (const n of ['arame', 'arameSobe', 'arameSeco', 'zelRajada', 'zelGolpe']) { expect(SFX[n], n).toBeTypeOf('function'); expect(TAKES[n], n).toBeGreaterThan(0); }
  });
});
