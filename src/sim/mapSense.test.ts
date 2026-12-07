import { describe, it, expect } from 'vitest';
import { idx, B_NONE } from './map';
import { Nav } from './nav';
import { parseLayout } from './layout';
import { ESCOLA_VELHA as ESCOLA } from './escolaVelha';

const map = parseLayout(ESCOLA);
const zoneAt = (l: number, x: number, z: number) => map.zoneOf[l][idx(x, z)];

describe('o mapa faz sentido', () => {
  it('toda sala com carteiras tem mesa do professor', () => {
    const rooms = new Set(map.props.filter((p) => p.kind === 'desk').map((p) => `${p.level}:${zoneAt(p.level, p.cx, p.cz)}`));
    expect(rooms.size).toBeGreaterThanOrEqual(5);
    for (const r of rooms) {
      const [l, z] = r.split(':').map(Number);
      const has = map.props.some((p) => p.kind === 'table' && p.level === l && zoneAt(l, p.cx, p.cz) === z);
      expect(has, map.zones[z].name).toBe(true);
    }
  });
  it('camas têm 2 m (duas células em linha)', () => {
    const beds = map.props.filter((p) => p.kind === 'bed');
    expect(beds.length).toBeGreaterThanOrEqual(8);
    for (const b of beds) {
      const n = beds.filter((o) => o.level === b.level && Math.abs(o.cx - b.cx) + Math.abs(o.cz - b.cz) === 1).length;
      expect(n, `cama (${b.cx},${b.cz})`).toBe(1);
    }
  });
  it('pátio: canteiros, postes com luz, bancos, lixeiras e bebedouro; nada disso fora do pátio', () => {
    const yard = map.zones.find((z) => z.kind === 'yard')!.id;
    const kinds = ['planter', 'post', 'bin', 'fountain'];
    for (const k of kinds) expect(map.props.some((p) => p.kind === k && p.level === 0 && zoneAt(0, p.cx, p.cz) === yard), k).toBe(true);
    for (const p of map.props) if (['planter', 'post'].includes(p.kind)) expect(zoneAt(p.level, p.cx, p.cz), p.kind).toBe(yard);
    expect(map.props.filter((p) => p.kind === 'bench' && zoneAt(0, p.cx, p.cz) === yard).length).toBeGreaterThanOrEqual(8);
    for (const p of map.props.filter((q) => q.kind === 'post')) expect(map.lamps.some((l) => l.level === 0 && l.x === p.cx + 0.5 && l.z === p.cz + 0.5 && l.y > 4)).toBe(true);
    expect(map.props.some((p) => p.kind === 'rubble' && zoneAt(0, p.cx, p.cz) === yard)).toBe(false);
  });
  it('pátio: dá para ir de qualquer porta a qualquer outra', () => {
    const nav = new Nav(map), yard = map.zones.find((z) => z.kind === 'yard')!;
    expect(yard.doors.length).toBe(8); // 4 doors, 2 cells each
    for (const a of yard.doors) for (const b of yard.doors) if (a !== b) {
      expect(map.block[0][idx(a.cx, a.cz)]).toBe(B_NONE);
      expect(nav.findPath({ x: a.cx + 0.5, y: 0, z: a.cz + 0.5 }, { x: b.cx + 0.5, y: 0, z: b.cz + 0.5 })).not.toBeNull();
    }
  });
  it('toda sala tem pelo menos 3 tipos de móvel', () => {
    for (const z of map.zones.filter((q) => q.kind === 'room')) {
      const kinds = new Set(map.props.filter((p) => p.level === z.level && zoneAt(p.level, p.cx, p.cz) === z.id).map((p) => p.kind));
      if (map.lockers.some((l) => l.level === z.level && zoneAt(l.level, l.cx, l.cz) === z.id)) kinds.add('locker');
      expect(kinds.size, z.name + ': ' + [...kinds].join(',')).toBeGreaterThanOrEqual(3);
    }
  });
});
