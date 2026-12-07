import { describe, it, expect, beforeAll } from 'vitest';
import { zelMusica, duracao, MUSICAS, VERSOES, NOMES, musicaNome, musicaEscolhida, escolherMusica, type Versao } from './zelMusica';

const SR = 22050;
const seeded = (s = 1) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const rms = (d: Float32Array) => { let e = 0; for (const v of d) e += v * v; return Math.sqrt(e / d.length); };
const feitas = {} as Record<Versao, [Float32Array, Float32Array][]>;
beforeAll(() => { for (const v of VERSOES) feitas[v] = [0, 1, 2, 3].map((b) => zelMusica(v, b)(SR, seeded(3))); }, 60_000);

describe('a música do Zelador', () => {
  it('duas versões, cada uma em quatro trechos com nome para o áudio', () => {
    expect(VERSOES).toEqual(['a', 'b']);
    for (const v of VERSOES) { expect(NOMES[v].length).toBeGreaterThan(3); for (let b = 0; b < 4; b++) expect(MUSICAS[musicaNome(v) + b], `${v}${b}`).toBeTypeOf('function'); }
  });
  it('os quatro trechos de uma versão têm o mesmo tamanho (trocam no mesmo ponto do compasso), em estéreo', () => {
    for (const v of VERSOES) {
      expect(duracao(v)).toBeGreaterThan(10); expect(duracao(v)).toBeLessThan(25);
      for (const [l, r] of feitas[v]) { expect(l.length).toBe(Math.round(duracao(v) * SR)); expect(r.length).toBe(l.length); }
    }
  });
  it('finita, sem estourar, e o mesmo ganho em todos: cada trecho mais forte que o anterior', () => {
    for (const v of VERSOES) {
      const r = feitas[v].map(([l, rr]) => {
        let peak = 0; for (let i = 0; i < l.length; i++) { if (!Number.isFinite(l[i]) || !Number.isFinite(rr[i])) throw new Error(v); peak = Math.max(peak, Math.abs(l[i]), Math.abs(rr[i])); }
        expect(peak, v).toBeLessThan(0.97); expect(peak, v).toBeGreaterThan(0.2);
        return rms(l);
      });
      for (let b = 1; b < 4; b++) expect(r[b], `${v}${b}`).toBeGreaterThan(r[b - 1] * 1.2);
      // far is quiet, the chase is loud: at least 8 dB between them
      expect(20 * Math.log10(r[3] / r[0]), v).toBeGreaterThan(8);
    }
  });
  it('emenda sem estalo: o fim de cada laço corre para o começo', () => {
    for (const v of VERSOES) for (const [l, r] of feitas[v]) for (const d of [l, r]) expect(Math.abs(d[0] - d[d.length - 1]), v).toBeLessThan(0.12);
  });
  it('o canal esquerdo e o direito não são iguais (tem largura)', () => {
    for (const v of VERSOES) { const [l, r] = feitas[v][3]; let diff = 0; for (let i = 0; i < l.length; i += 7) diff += Math.abs(l[i] - r[i]); expect(diff / (l.length / 7), v).toBeGreaterThan(0.01); }
  });
  it('a escolha: A sem nada escolhido; o menu troca e vale na hora', () => {
    expect(musicaEscolhida()).toBe('a');
    escolherMusica('b'); expect(musicaEscolhida()).toBe('b');
    escolherMusica('a'); expect(musicaEscolhida()).toBe('a');
  });
});
