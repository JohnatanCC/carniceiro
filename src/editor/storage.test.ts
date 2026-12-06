import { describe, it, expect } from 'vitest';
import { listMaps, saveMap, getMap, deleteMap, playMapId, setPlayMap } from './storage';
import { blankMap } from './model';

const mem = () => { const d = new Map<string, string>(); return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v), removeItem: (k: string) => void d.delete(k) }; };

describe('mapas salvos', () => {
  it('salva, lista do mais novo ao mais velho, regrava pelo id e apaga', () => {
    const s = mem();
    const a = saveMap(null, blankMap('A', 32, 1), s, 1000);
    const b = saveMap(null, blankMap('B', 32, 1), s, 2000);
    expect(listMaps(s).map((m) => m.name)).toEqual(['B', 'A']);
    saveMap(a.id, { ...blankMap('A2', 32, 1) }, s, 3000);
    expect(listMaps(s).map((m) => m.name)).toEqual(['A2', 'B']);
    expect(getMap(b.id, s)?.map.name).toBe('B');
    setPlayMap(b.id, s); deleteMap(b.id, s);
    expect(listMaps(s).length).toBe(1); expect(playMapId(s)).toBe('');
  });
  it('dados estragados não quebram a lista', () => {
    const s = mem(); s.setItem('carniceiro.mapas', '{oops');
    expect(listMaps(s)).toEqual([]);
  });
});
