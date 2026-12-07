import { describe, it, expect } from 'vitest';
import { buildMap, idx, H, B_NONE, B_PROP, SOLID } from '../sim/map';
import { rng } from '../sim/rng';
import { deskFacing } from './furniture';
import { decorItems } from './decor';
import { ESCOLA_VELHA } from '../sim/escolaVelha';

/** the old school, furnished (desks face the blackboard); the new one gets its own check below */
const map = buildMap(1, ESCOLA_VELHA), items = decorItems(map, rng(77));
const zoneAt = (l: number, x: number, z: number) => map.zoneOf[l][idx(x, z)];

describe('decoração', () => {
  it('toda sala de aula tem lousa na parede para onde as carteiras olham', () => {
    const rooms = map.zones.filter((z) => z.type === 'class');
    expect(rooms.length).toBe(5);
    for (const z of rooms) {
      const desks = map.props.filter((p) => p.kind === 'desk' && p.level === z.level && zoneAt(p.level, p.cx, p.cz) === z.id);
      const [fx, fz] = deskFacing(map, desks[0]);
      const board = items.find((it) => it.kind === 'blackboard' && it.zone === z.id);
      expect(board, z.name).toBeDefined();
      expect([board!.wall!.dx, board!.wall!.dz], z.name).toEqual([fx, fz]);
    }
  });
  it('toda sala tem pelo menos 5 coisas nas paredes, e todo corredor pelo menos 1', () => {
    for (const z of map.zones) {
      const n = items.filter((it) => it.zone === z.id && it.wall).length;
      if (z.kind === 'room') expect(n, z.name).toBeGreaterThanOrEqual(5);
      if (z.kind === 'corridor' && z.free.length > 40) expect(n, z.name).toBeGreaterThanOrEqual(1);
    }
  });
  it('coisas de parede ficam coladas na parede, sobre células da própria sala, sem tampar porta, janela ou móvel alto', () => {
    for (const it of items) if (it.wall) {
      const { dx, dz, cells } = it.wall, y0 = it.level * H;
      for (const [cx, cz] of cells) {
        expect(map.cells[it.level][idx(cx + dx, cz + dz)], it.kind).toBe(SOLID);
        expect(zoneAt(it.level, cx, cz)).toBe(it.zone);
        if (it.box.min.y < y0 + 2.1) expect([B_NONE, B_PROP]).toContain(map.block[it.level][idx(cx, cz)]);
      }
      // thin: never more than 0.25 m out from the wall face
      const face = dx ? cells[0][0] + 0.5 + dx * 0.5 : cells[0][1] + 0.5 + dz * 0.5;
      const out = dx ? (dx > 0 ? face - it.box.min.x : it.box.max.x - face) : (dz > 0 ? face - it.box.min.z : it.box.max.z - face);
      expect(out, it.kind).toBeLessThanOrEqual(0.25);
      expect(it.box.max.y).toBeLessThanOrEqual(y0 + 3.2);
    }
  });
  it('a escola nova: toda sala tem pelo menos 5 coisas nas paredes, e todo corredor pelo menos 1', () => {
    const m = buildMap(1), its = decorItems(m, rng(77));
    for (const z of m.zones) {
      if (z.kind !== 'room' && z.kind !== 'corridor') continue;
      expect(its.filter((d) => d.zone === z.id).length, z.name).toBeGreaterThanOrEqual(z.kind === 'room' ? 5 : 1);
    }
  });
  it('papéis no chão ficam em células livres', () => {
    const floor = items.filter((it) => !it.wall);
    expect(floor.length).toBeGreaterThan(40);
    for (const it of floor) {
      const cx = Math.floor((it.box.min.x + it.box.max.x) / 2), cz = Math.floor((it.box.min.z + it.box.max.z) / 2);
      expect(map.block[it.level][idx(cx, cz)]).toBe(B_NONE);
      expect(it.box.max.y).toBeLessThan(it.level * H + 0.08);
    }
  });
});
