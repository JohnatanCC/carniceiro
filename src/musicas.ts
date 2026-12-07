import { MUSICAS as ZEL } from './zelMusica';
import { CARN_MUSICAS } from './carnMusica';
import type { Musica } from './zelMusica';

/** Every nightmare's own music, by the name of each built loop (`zelMusica0` …, `carnMusica0` …): audio.ts and its worker build from here. */
export const MUSICAS: Record<string, Musica> = { ...ZEL, ...CARN_MUSICAS };
