/**
 * Writes demo-musica/zelador-A.wav and -B.wav: each version going from far to the chase the way the game plays it
 * (one loop of each section, two of the chase, crossing in 0.6 s at the same point in the bar). `npm run musica`.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { zelMusica, duracao, NOMES, VERSOES } from '../src/zelMusica';

const SR = 44100, FADE = 0.6;
let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
mkdirSync('demo-musica', { recursive: true });
for (const v of VERSOES) {
  const L = duracao(v), plan = [0, 1, 2, 3, 3], N = Math.round(L * SR), out = [new Float32Array(N * plan.length + SR * 2), new Float32Array(N * plan.length + SR * 2)];
  const secs: [Float32Array, Float32Array][] = [];
  for (const b of [0, 1, 2, 3]) { const t0 = performance.now(); secs.push(zelMusica(v, b)(SR, rnd)); console.log(`${v} ${b}: ${(performance.now() - t0).toFixed(0)} ms`); }
  const F = Math.round(FADE * SR);
  for (let k = 0; k < plan.length; k++) {
    const [l, r] = secs[plan[k]], from = k * N;
    // this section fades in over the first 0.6 s (from silence at the very start), and runs on 0.6 s past its loop, fading out
    for (let i = 0; i < N + F; i++) {
      const g = (k === 0 && i < F) ? i / F : k > 0 && i < F ? i / F : i >= N ? 1 - (i - N) / F : 1;
      if (k === plan.length - 1 && i >= N) break;
      out[0][from + i] += l[i % N] * g; out[1][from + i] += r[i % N] * g;
    }
  }
  const len = N * plan.length, buf = Buffer.alloc(44 + len * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 4, 40);
  let peak = 0;
  for (let i = 0; i < len; i++) for (let c = 0; c < 2; c++) { const x = Math.max(-1, Math.min(1, out[c][i])); peak = Math.max(peak, Math.abs(x)); buf.writeInt16LE(Math.round(x * 32767), 44 + i * 4 + c * 2); }
  const f = `demo-musica/zelador-${v.toUpperCase()}.wav`; writeFileSync(f, buf);
  console.log(`${f}: ${NOMES[v]}, ${(len / SR).toFixed(1)} s (loop ${L.toFixed(2)} s), pico ${peak.toFixed(2)}`);
}
