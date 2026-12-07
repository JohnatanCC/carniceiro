/** Builds a nightmare's music off the main thread (zelMusica.ts, carnMusica.ts): asked for a section by name, answers with its two channels. */
import { MUSICAS } from './musicas';

const me = self as unknown as { onmessage: ((e: MessageEvent<{ nome: string; sr: number }>) => void) | null; postMessage(m: unknown, t: Transferable[]): void };
me.onmessage = (e) => {
  const make = MUSICAS[e.data.nome]; if (!make) return;
  const [l, r] = make(e.data.sr);
  me.postMessage({ nome: e.data.nome, l, r }, [l.buffer, r.buffer]);
};
