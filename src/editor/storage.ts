import { migrate, type EditMap } from './model';

/** Maps made in the editor, kept in the browser (localStorage). */
export interface Saved { id: string; name: string; updated: number; map: EditMap }
const KEY = 'carniceiro.mapas', PLAY = 'carniceiro.mapaJogo';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

export function listMaps(s = store()): Saved[] {
  try { return (JSON.parse(s?.getItem(KEY) ?? '[]') as Saved[]).map((m) => ({ ...m, map: migrate(m.map, m.id) })).sort((a, b) => b.updated - a.updated); } catch { return []; }
}
export function getMap(id: string, s = store()): Saved | null { return listMaps(s).find((m) => m.id === id) ?? null; }
export function saveMap(id: string | null, map: EditMap, s = store(), now = Date.now()): Saved {
  const all = listMaps(s), saved: Saved = { id: id ?? `m${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, name: map.name, updated: now, map };
  s?.setItem(KEY, JSON.stringify([saved, ...all.filter((m) => m.id !== saved.id)]));
  return saved;
}
export function deleteMap(id: string, s = store()) {
  s?.setItem(KEY, JSON.stringify(listMaps(s).filter((m) => m.id !== id)));
  if (playMapId(s) === id) setPlayMap('', s);
}
/** The map NOVO JOGO plays ('' = the school). */
export const playMapId = (s = store()) => s?.getItem(PLAY) ?? '';
export const setPlayMap = (id: string, s = store()) => s?.setItem(PLAY, id);
