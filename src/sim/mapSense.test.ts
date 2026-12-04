import { describe, it, expect } from 'vitest';
import { idx } from './map';
import { parseLayout } from './layout';
import { ESCOLA } from './layoutData';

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
});
