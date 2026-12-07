import { describe, it, expect, beforeAll } from 'vitest';
import { carnMusica, DURACAO_CARNE, CARN_MUSICAS, CARNE, PULSO } from './carnMusica';
import { MUSICAS } from './musicas';
import { MUSICA } from './zelMusica';

const SR = 22050;
const seeded = (s = 1) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const rms = (d: Float32Array) => { let e = 0; for (const v of d) e += v * v; return Math.sqrt(e / d.length); };
let feitas: [Float32Array, Float32Array][] = [];
beforeAll(() => { feitas = [0, 1, 2, 3].map((b) => carnMusica(b)(SR, seeded(5))); }, 60_000);

describe('a música do Carniceiro', () => {
  it('quatro trechos com nome para o áudio, ao lado dos do Zelador', () => {
    for (let b = 0; b < 4; b++) { expect(CARN_MUSICAS[CARNE + b], String(b)).toBeTypeOf('function'); expect(MUSICAS[CARNE + b]).toBe(CARN_MUSICAS[CARNE + b]); expect(MUSICAS[MUSICA + b]).toBeTypeOf('function'); }
  });
  it('os quatro trechos têm o mesmo tamanho, em estéreo', () => {
    expect(DURACAO_CARNE).toBeGreaterThan(10); expect(DURACAO_CARNE).toBeLessThan(25);
    for (const [l, r] of feitas) { expect(l.length).toBe(Math.round(DURACAO_CARNE * SR)); expect(r.length).toBe(l.length); }
  });
  it('finita, sem estourar: cada trecho mais forte que o anterior, a perseguição bem acima do longe', () => {
    const r = feitas.map(([l, rr]) => {
      let peak = 0; for (let i = 0; i < l.length; i++) { if (!Number.isFinite(l[i]) || !Number.isFinite(rr[i])) throw new Error('NaN'); peak = Math.max(peak, Math.abs(l[i]), Math.abs(rr[i])); }
      expect(peak).toBeLessThan(0.97); expect(peak).toBeGreaterThan(0.2);
      return rms(l);
    });
    for (let b = 1; b < 4; b++) expect(r[b], String(b)).toBeGreaterThan(r[b - 1] * 1.2);
    expect(20 * Math.log10(r[3] / r[0])).toBeGreaterThan(8);
  });
  it('a batida acelera: o pulso encurta a cada trecho, e a perseguição dobra no meio', () => {
    for (let k = 1; k < PULSO.length; k++) expect(PULSO[k]).toBeLessThan(PULSO[k - 1]);
  });
  it('perto ele soa mais pesado nos graves que longe, e a perseguição mais ainda', () => {
    const grave = ([l]: [Float32Array, Float32Array]) => { let lo = 0, e = 0; const a = 1 - Math.exp(-2 * Math.PI * 160 / SR); for (const v of l) { lo += (v - lo) * a; e += lo * lo; } return Math.sqrt(e / l.length); };
    const g = feitas.map(grave); expect(g[2]).toBeGreaterThan(g[0]); expect(g[3]).toBeGreaterThan(g[1]);
  });
  it('suja: a perseguição é distorcida (muito mais cheia que um som limpo: pouca diferença entre pico e média)', () => {
    const crista = ([l]: [Float32Array, Float32Array]) => { let p = 0; for (const v of l) p = Math.max(p, Math.abs(v)); return p / rms(l); };
    expect(crista(feitas[3])).toBeLessThan(4);
  });
  it('emenda sem estalo: o fim de cada laço corre para o começo', () => {
    for (const [l, r] of feitas) for (const d of [l, r]) expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThan(0.12);
  });
  it('tem largura', () => {
    const [l, r] = feitas[3]; let diff = 0; for (let i = 0; i < l.length; i += 7) diff += Math.abs(l[i] - r[i]); expect(diff / (l.length / 7)).toBeGreaterThan(0.01);
  });
});
