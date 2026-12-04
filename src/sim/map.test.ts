import { describe, it, expect } from 'vitest';
import { buildMap, H, idx, isOpen, B_NONE, surface } from './map';
import { Nav } from './nav';

describe('mapa', () => {
  const map = buildMap(1), nav = new Nav(map);
  it('frente dos armários livre em 20 seeds', () => { for (let s = 1; s <= 20; s++) { const m = buildMap(s); for (const l of m.lockers) expect(m.block[l.level][idx(l.cx + l.dx, l.cz + l.dz)], `seed ${s} locker ${l.id}`).toBe(B_NONE); } });
  const from = { x: map.spawn.x, y: 0, z: map.spawn.z };
  const reach = (x: number, z: number, y: number) => nav.findPath(from, { x, y, z });
  it('toda gaveta/armário de busca tem acesso a partir do início', () => {
    for (const c of map.containers) {
      const p = reach(c.cx + 0.5, c.cz + 0.5, c.level * H);
      expect(p, `container ${c.id} (${c.cx},${c.cz}) L${c.level}`).not.toBeNull();
    }
  });
  it('a frente de todo armário do Carniceiro é livre e alcançável', () => {
    for (const l of map.lockers) {
      expect(isOpen(map, l.level, l.cx + l.dx, l.cz + l.dz), `locker ${l.id}`).toBe(true);
      expect(map.block[l.level][idx(l.cx + l.dx, l.cz + l.dz)], `locker ${l.id} frente`).toBe(B_NONE);
      expect(reach(l.cx + l.dx + 0.5, l.cz + l.dz + 0.5, l.level * H), `locker ${l.id}`).not.toBeNull();
    }
  });
  it('saída e as duas escadas ligam os andares', () => {
    expect(reach(map.exit.x, map.exit.z, 0)).not.toBeNull();
    expect(reach(4.5, 5.5, H)).not.toBeNull();
    expect(reach(41.5, 40.5, H)).not.toBeNull();
    expect(reach(map.monsterSpawn.x, map.monsterSpawn.z, H)).not.toBeNull();
  });
  it('janelas e paletes ficam em células abertas com os dois lados livres', () => {
    for (const w of map.windows) {
      const [ax, az] = w.passX ? [1, 0] : [0, 1];
      expect(surface(map, w.cx + 0.5 + ax, w.cz + 0.5 + az, w.level * H), `janela ${w.id}`).not.toBeNull();
      expect(surface(map, w.cx + 0.5 - ax, w.cz + 0.5 - az, w.level * H), `janela ${w.id}`).not.toBeNull();
    }
    for (const p of map.pallets) for (const [cx, cz] of p.cells) expect(surface(map, cx + 0.5, cz + 0.5, p.level * H), `palete ${p.id}`).not.toBeNull();
  });
  it('desabamentos têm desvio: os dois lados continuam ligados', () => {
    expect(nav.findPath({ x: 35.5, y: 0, z: 12.5 }, { x: 35.5, y: 0, z: 18.5 })).not.toBeNull();
    expect(nav.findPath({ x: 10.5, y: 0, z: 24.5 }, { x: 10.5, y: 0, z: 30.5 })).not.toBeNull();
    expect(nav.findPath({ x: 10.5, y: H, z: 26.5 }, { x: 10.5, y: H, z: 32.5 })).not.toBeNull();
    expect(nav.findPath({ x: 18.5, y: H, z: 10.5 }, { x: 24.5, y: H, z: 10.5 })).not.toBeNull();
  });
  it('linha de visão: corredor livre vê, parede bloqueia', () => {
    expect(nav.los({ x: 10.5, y: 0, z: 30.5 }, { x: 10.5, y: 0, z: 40.5 })).toBe(true);
    expect(nav.los({ x: 10.5, y: 0, z: 40.5 }, { x: 23.5, y: 0, z: 41.5 })).toBe(false);
    expect(nav.los({ x: 10.5, y: 0, z: 40.5 }, { x: 10.5, y: H, z: 40.5 })).toBe(false);
  });
  it('em 20 seeds: 3 chaves em 3 salas diferentes, ao menos uma por andar, kit na enfermaria', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = buildMap(seed), n = new Nav(m);
      const keys = m.containers.filter((c) => c.loot === 'key');
      expect(keys.length).toBe(3);
      expect(new Set(keys.map((k) => k.zone)).size).toBe(3);
      expect(new Set(keys.map((k) => k.level)).size).toBe(2);
      for (const k of keys) expect(n.findPath(from, { x: k.cx + 0.5, y: k.level * H, z: k.cz + 0.5 })).not.toBeNull();
      const inf = m.zones.find((z) => z.type === 'infirmary')!;
      expect(m.containers.some((c) => c.zone === inf.id && c.loot === 'medkit')).toBe(true);
      expect(m.containers.filter((c) => c.loot === 'medkit').length).toBe(3);
    }
  });
});
