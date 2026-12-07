import { describe, it, expect } from 'vitest';
import { H, idx, isOpen, B_NONE, B_RUBBLE, surface, assignLoot, GameMap, buildMap, FLOOR } from './map';
import { parseLayout } from './layout';
import { ESCOLA_VELHA as ESCOLA } from './escolaVelha';
import { Nav, P3 } from './nav';
import { rng } from './rng';

const build = (seed: number): GameMap => { const m = parseLayout(ESCOLA); assignLoot(m, rng(seed), ESCOLA.infirmaryMedkit!); return m; };
const len = (p: P3[] | null, from: P3) => { if (!p) return Infinity; let d = 0, a = from; for (const b of p) { d += Math.hypot(b.x - a.x, b.z - a.z); a = b; } return d; };

describe('escola nova', () => {
  const map = build(1), nav = new Nav(map), mk = map.marks;
  const from = mk.spawn;
  const reach = (x: number, z: number, y: number) => nav.findPath(from, { x, y, z });

  it('tem os marcos usados pelos testes', () => {
    for (const k of ['spawn', 'monsterSpawn', 'exit', 'escadaNO_topo', 'escadaSE_topo', 'corr_a', 'corr_b', 'corr_lado', 'longe2', 'perto_chave', 'rubE_n', 'rubE_s', 'rubN_w', 'rubN_e']) expect(mk[k], k).toBeDefined();
  });
  it('frente de todo armário do Carniceiro é livre e alcançável', () => {
    for (const l of map.lockers) {
      expect(map.block[l.level][idx(l.cx + l.dx, l.cz + l.dz)], `armário ${l.id}`).toBe(B_NONE);
      expect(reach(l.cx + l.dx + 0.5, l.cz + l.dz + 0.5, l.level * H), `armário ${l.id} (${l.cx},${l.cz}) L${l.level}`).not.toBeNull();
    }
  });
  it('toda gaveta/armário de busca é alcançável', () => {
    for (const c of map.containers) expect(reach(c.cx + 0.5, c.cz + 0.5, c.level * H), `contêiner ${c.id} (${c.cx},${c.cz}) L${c.level}`).not.toBeNull();
  });
  it('saída, escadas e o início do Carniceiro ligados', () => {
    for (const k of ['exit', 'escadaNO_topo', 'escadaSE_topo', 'monsterSpawn', 'longe2']) expect(reach(mk[k].x, mk[k].z, mk[k].y), k).not.toBeNull();
  });
  it('janelas e barricadas em células abertas com os dois lados livres', () => {
    for (const w of map.windows) {
      const [ax, az] = w.passX ? [1, 0] : [0, 1];
      expect(surface(map, w.cx + 0.5 + ax, w.cz + 0.5 + az, w.level * H), `janela ${w.id}`).not.toBeNull();
      expect(surface(map, w.cx + 0.5 - ax, w.cz + 0.5 - az, w.level * H), `janela ${w.id}`).not.toBeNull();
    }
    for (const p of map.pallets) for (const [cx, cz] of p.cells) expect(surface(map, cx + 0.5, cz + 0.5, p.level * H), `barricada ${p.id}`).not.toBeNull();
  });
  it('desabamentos têm desvio', () => {
    expect(nav.findPath(mk.rubE_n, mk.rubE_s)).not.toBeNull();
    expect(nav.findPath(mk.rubN_w, mk.rubN_e)).not.toBeNull();
  });
  it('linha de visão: corredor livre vê, parede e andar bloqueiam', () => {
    expect(nav.los(mk.corr_a, mk.corr_b)).toBe(true);
    expect(Math.hypot(mk.corr_a.x - mk.corr_b.x, mk.corr_a.z - mk.corr_b.z)).toBeCloseTo(10);
    expect(nav.los(mk.corr_a, mk.corr_lado)).toBe(false);
    expect(nav.los(mk.corr_a, { ...mk.corr_a, y: H })).toBe(false);
  });
  it('toda porta de sala tem ao menos 2 m', () => {
    for (const z of map.zones) if (z.kind === 'room') {
      const left = new Set(z.doors.map((d) => `${d.cx},${d.cz}`));
      for (const d of z.doors) {
        if (!left.has(`${d.cx},${d.cz}`)) continue;
        let n = 0; const stack = [[d.cx, d.cz]];
        while (stack.length) { const [x, y] = stack.pop()!; const k = `${x},${y}`; if (!left.has(k)) continue; left.delete(k); n++; stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
        expect(n, `${z.name}: porta em ${d.cx},${d.cz}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('corredores têm 4 m e ao menos 3 m livres em toda seção', () => {
    for (const z of map.zones) if (z.kind === 'corridor') {
      const w = z.x1 - z.x0 + 1, d = z.z1 - z.z0 + 1;
      expect(Math.min(w, d), z.name).toBeGreaterThanOrEqual(4);
      const alongX = w >= d;
      for (let t = alongX ? z.x0 : z.z0; t <= (alongX ? z.x1 : z.z1); t++) {
        let free = 0;
        for (let s = alongX ? z.z0 : z.x0; s <= (alongX ? z.z1 : z.x1); s++) {
          const [cx, cz] = alongX ? [t, s] : [s, t];
          if (isOpen(map, z.level, cx, cz) && map.block[z.level][idx(cx, cz)] === B_NONE) free++;
        }
        expect(free, `${z.name} em ${t}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('toda barricada tem laço de 10 a 16 m', () => {
    for (const p of map.pallets) {
      const [cx, cz] = p.cells[0], [ax, az] = p.alongX ? [0, 1] : [1, 0], y = p.level * H;
      const a = { x: cx + 0.5 - ax, y, z: cz + 0.5 - az }, b = { x: cx + 0.5 + ax, y, z: cz + 0.5 + az };
      for (const [x, z] of p.cells) map.block[p.level][idx(x, z)] = B_RUBBLE;
      const d = len(nav.findPath(a, b), a);
      for (const [x, z] of p.cells) map.block[p.level][idx(x, z)] = B_NONE;
      expect(d, `barricada ${p.id} (${cx},${cz}) L${p.level}`).toBeGreaterThanOrEqual(10);
      expect(d, `barricada ${p.id} (${cx},${cz}) L${p.level}`).toBeLessThanOrEqual(16);
    }
    expect(map.pallets.length).toBeGreaterThanOrEqual(9);
    for (const lvl of [0, 1]) expect(map.pallets.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(4);
  });
  it('ao menos 3 barricadas em sala de duas portas ou a até 4 m de uma janela', () => {
    const good = map.pallets.filter((p) => {
      const z = map.zones[map.zoneOf[p.level][idx(p.cells[0][0], p.cells[0][1])]];
      if (z && z.kind === 'room' && z.doors.length >= 4) return true;
      return map.windows.some((w) => w.level === p.level && p.cells.some(([x, zz]) => Math.hypot(w.cx - x, w.cz - zz) <= 4));
    });
    expect(good.length).toBeGreaterThanOrEqual(3);
  });
  it('7 salas jogáveis por andar', () => {
    for (const lvl of [0, 1]) expect(map.zones.filter((z) => z.kind === 'room' && z.level === lvl).length, `andar ${lvl}`).toBe(7);
  });
  it('a pé até o contêiner mais distante: no máximo 130 m', () => {
    let worst = 0;
    for (const c of map.containers) worst = Math.max(worst, len(reach(c.cx + 0.5, c.cz + 0.5, c.level * H), from));
    expect(worst).toBeLessThanOrEqual(130);
  });
  it('em 20 seeds: 3 chaves em 3 salas, ao menos uma por andar, kit na enfermaria, 3 kits', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = build(seed);
      const keys = m.containers.filter((c) => c.loot === 'key');
      expect(keys.length).toBe(3);
      expect(new Set(keys.map((k) => k.zone)).size).toBe(3);
      expect(new Set(keys.map((k) => k.level)).size).toBe(2);
      for (const k of keys) expect(['lobby', 'reception']).not.toContain(m.zones[k.zone].type);
      const inf = m.zones.find((z) => z.type === 'infirmary')!;
      expect(m.containers.some((c) => c.zone === inf.id && c.loot === 'medkit')).toBe(true);
      expect(m.containers.filter((c) => c.loot === 'medkit').length).toBe(3);
    }
  });
});

const lootSig = (m: GameMap) => m.containers.map((c) => (c.loot === 'key' ? 'k' : c.loot === 'medkit' ? 'm' : c.loot === 'lock' ? 'l' : '-')).join('');
describe('mapa da partida', () => {
  it('buildMap without options is unchanged', () => {
    const before: Record<number, string> = {
      2: '--l-l-kl-ll-l--mll-kl-l-m-l--------m--l---k',
      3: '-ml-llkll----llm----l---k-l-------l---k-llm',
      4: '--llm-l-k-lk--lml----ll------lm--l----kl--l',
      5: '--lk-l--k--l---m-llll--m--l----l--lk--l--ml',
    };
    for (const [s, sig] of Object.entries(before)) expect(lootSig(buildMap(Number(s), ESCOLA))).toBe(sig);
    expect(buildMap(2).exit2).toBeUndefined();
  });
  it('match maps have exactly n keys, 3 medkits and no locks', () => {
    for (let n = 1; n <= 12; n++) for (const s of [1, 7]) {
      const sig = lootSig(buildMap(s, undefined, { keys: n, locks: false, secondExit: true }));
      expect([...sig].filter((c) => c === 'k')).toHaveLength(n);
      expect([...sig].filter((c) => c === 'm')).toHaveLength(3);
      expect(sig).not.toContain('l');
    }
    // keys go to different rooms while there are rooms enough, and never the lobby or reception
    const m = buildMap(3, undefined, { keys: 6, locks: false }), keyZones = m.containers.filter((c) => c.loot === 'key').map((c) => m.zones[c.zone]);
    expect(new Set(keyZones.map((z) => z.id)).size).toBe(6);
    for (const z of keyZones) expect(['lobby', 'reception']).not.toContain(z.type);
    expect(new Set(keyZones.map((z) => z.level)).size).toBe(2);
  });
  it("the school's second exit is on the ground floor, reachable and far from the first", () => {
    const m = buildMap(1, undefined, { secondExit: true }), e = m.exit2!;
    expect(e).toBeDefined();
    expect(m.cells[0][idx(Math.floor(e.x), Math.floor(e.z))]).toBe(FLOOR);
    expect(m.cells[0][idx(e.cx, e.cz)]).not.toBe(FLOOR);
    expect(Math.hypot(e.x - m.exit.x, e.z - m.exit.z)).toBeGreaterThanOrEqual(30);
    const nav = new Nav(m);
    expect(nav.findPath({ x: m.spawn.x, y: 0, z: m.spawn.z }, { x: e.x, y: 0, z: e.z })).not.toBeNull();
  });
});
