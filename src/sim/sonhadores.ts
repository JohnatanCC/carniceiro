/**
 * Os sonhadores: quatro pessoas, cada uma com uma vantagem.
 * - Denis salta janelas e barricadas mais depressa (DENIS_SALTO do tempo).
 * - Bianca começa com um kit médico.
 * - Emy salta e pisa no vidro em silêncio; o silêncio se gasta e volta em EMY_RECARGA s.
 * - Douglas começa com DOUGLAS_EXTRA cartuchos a mais e cada busca lhe dá de 1 a DOUGLAS_BUSCA cartuchos (não 1).
 */
export type SonKind = 'denis' | 'bianca' | 'emy' | 'douglas';
export const SON_KINDS: SonKind[] = ['denis', 'bianca', 'emy', 'douglas'];
export const SON_NAMES: Record<SonKind, string> = { denis: 'Denis', bianca: 'Bianca', emy: 'Emy', douglas: 'Douglas' };
export const SON_PERKS: Record<SonKind, string> = {
  denis: 'Salta janelas e barricadas mais rápido.',
  bianca: 'Começa com um kit médico.',
  emy: 'Saltos e vidro em silêncio (recarga de 20 s).',
  douglas: '+6 cartuchos; cada busca dá de 1 a 3.',
};
export const DENIS_SALTO = 0.6, EMY_RECARGA = 20, DOUGLAS_EXTRA = 6, DOUGLAS_BUSCA = 3;
/** the dreamer in the `place`-th seat of a room, when they have not chosen: each a different one */
export const sonPadrao = (place: number): SonKind => SON_KINDS[((place % SON_KINDS.length) + SON_KINDS.length) % SON_KINDS.length];
/** Who a room member is as a dreamer: their choice, or the one their seat among the dreamers gives. */
export function sonDe(members: { id: string; side: string; son?: SonKind }[], id: string): SonKind {
  const ds = members.filter((m) => m.side === 'sonhador'), k = ds.findIndex((m) => m.id === id);
  return ds[k]?.son ?? sonPadrao(Math.max(0, k));
}
