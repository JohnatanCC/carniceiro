import type { Finish, FinishPart } from '../sim/finishes';
import { TEXTURE_URLS } from '../render/textures';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const part = (p: FinishPart, grow: number) => (
  <span style={{ flex: grow, backgroundImage: `url(${TEXTURE_URLS[`${p.tex}_a`]})`, backgroundSize: '64px', backgroundColor: hex(p.tint ?? 0xffffff), backgroundBlendMode: 'multiply' }} />
);
/** A finish as the editor shows it: its own texture, tinted when it is paint; the dado below when it has one. */
export function Swatch({ f, big = false }: { f: Finish; big?: boolean }) {
  return <i className={'ed-swatch' + (big ? ' big' : '')}>{part(f, 45)}{f.lower && part(f.lower, 55)}</i>;
}
