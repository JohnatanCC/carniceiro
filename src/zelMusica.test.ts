import { describe, it, expect, beforeAll } from 'vitest';
import { zelMusica, DURACAO, MUSICAS, MUSICA } from './zelMusica';

const SR = 22050;
const seeded = (s = 1) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const rms = (d: Float32Array) => { let e = 0; for (const v of d) e += v * v; return Math.sqrt(e / d.length); };
let feitas: [Float32Array, Float32Array][] = [];
beforeAll(() => { feitas = [0, 1, 2, 3].map((b) => zelMusica(b)(SR, seeded(3))); }, 60_000);

describe('a música do Zelador', () => {
  it('quatro trechos com nome para o áudio', () => { for (let b = 0; b < 4; b++) expect(MUSICAS[MUSICA + b], String(b)).toBeTypeOf('function'); });
  it('os quatro trechos têm o mesmo tamanho (trocam no mesmo ponto do compasso), em estéreo', () => {
    expect(DURACAO).toBeGreaterThan(10); expect(DURACAO).toBeLessThan(25);
    for (const [l, r] of feitas) { expect(l.length).toBe(Math.round(DURACAO * SR)); expect(r.length).toBe(l.length); }
  });
  it('finita, sem estourar, e o mesmo ganho em todos: cada trecho mais forte que o anterior', () => {
    const r = feitas.map(([l, rr]) => {
      let peak = 0; for (let i = 0; i < l.length; i++) { if (!Number.isFinite(l[i]) || !Number.isFinite(rr[i])) throw new Error('NaN'); peak = Math.max(peak, Math.abs(l[i]), Math.abs(rr[i])); }
      expect(peak).toBeLessThan(0.97); expect(peak).toBeGreaterThan(0.2);
      return rms(l);
    });
    for (let b = 1; b < 4; b++) expect(r[b], String(b)).toBeGreaterThan(r[b - 1] * 1.2);
    // far is quiet, the chase is loud: at least 8 dB between them
    expect(20 * Math.log10(r[3] / r[0])).toBeGreaterThan(8);
  });
  it('emenda sem estalo: o fim de cada laço corre para o começo', () => {
    for (const [l, r] of feitas) for (const d of [l, r]) expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThan(0.12);
  });
  it('o canal esquerdo e o direito não são iguais (tem largura)', () => {
    const [l, r] = feitas[3]; let diff = 0; for (let i = 0; i < l.length; i += 7) diff += Math.abs(l[i] - r[i]); expect(diff / (l.length / 7)).toBeGreaterThan(0.01);
  });
});
