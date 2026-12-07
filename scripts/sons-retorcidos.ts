/** Writes demo-musica/retorcidos.wav: every take of the Retorcidos' screams, the Lâmina Mortal's and the fall's wail, one after another. `npm run sons`. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { SFX, TAKES } from '../src/sfx';

const SR = 44100, GAP = 0.6;
let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const parts: Float32Array[] = [];
for (const n of ['retGrito', 'lamGrito', 'retAgonia']) {
  for (let k = 0; k < TAKES[n]; k++) { parts.push(SFX[n](SR, rnd)); parts.push(new Float32Array(Math.round(GAP * SR))); }
  parts.push(new Float32Array(SR));
}
const len = parts.reduce((a, p) => a + p.length, 0), buf = Buffer.alloc(44 + len * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
let i = 0; for (const p of parts) for (const v of p) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * 0.9)) * 32767), 44 + 2 * i++);
mkdirSync('demo-musica', { recursive: true }); writeFileSync('demo-musica/retorcidos.wav', buf);
console.log(`demo-musica/retorcidos.wav: ${(len / SR).toFixed(1)} s`);
