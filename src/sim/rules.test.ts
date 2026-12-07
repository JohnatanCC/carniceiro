import { describe, it, expect } from 'vitest';
import { buildMap, idx, B_PALLET, B_NONE, H } from './map';
import { rng } from './rng';
import {
  searchContainer, takeMedkit, dropPallet, breakPallet, pushOffPallet, underPallet, palletVaultTarget,
  newSkill, stepSkill, stepGun, fireGun, BARRELS, START_SHELLS, type Inventory,
} from './rules';

const inv = (): Inventory => ({ keys: 0, locks: 0, medkit: 0, gun: { loaded: BARRELS, reserve: START_SHELLS - BARRELS, reloading: 0, cooldown: 0 } });

describe('rules', () => {
  it('searchContainer gives a shell and the loot once', () => {
    const m = buildMap(1), c = m.containers.find((x) => x.loot === 'key')!, v = inv(), r0 = v.gun.reserve;
    expect(searchContainer(c, v)).toBe('key');
    expect(v.keys).toBe(1); expect(v.gun.reserve).toBe(r0 + 1);
    expect(c.searched).toBe(true); expect(c.loot).toBeNull();
  });
  it('a second medkit while carrying a full one stays in the container', () => {
    const m = buildMap(1), c = m.containers.find((x) => x.loot === 'medkit')!, v = inv();
    v.medkit = 4;
    expect(searchContainer(c, v)).toBe('full-medkit');
    expect(c.loot).toBe('medkit');
    v.medkit = 1;
    expect(takeMedkit(c, v)).toBe(true); expect(v.medkit).toBe(4); expect(c.loot).toBeNull();
  });
  it('dropPallet blocks its cells and breakPallet frees them', () => {
    const m = buildMap(1), pl = m.pallets[0];
    dropPallet(m, pl);
    expect(pl.state).toBe('down');
    for (const [cx, cz] of pl.cells) expect(m.block[pl.level][idx(cx, cz)]).toBe(B_PALLET);
    breakPallet(m, pl);
    expect(pl.state).toBe('broken');
    for (const [cx, cz] of pl.cells) expect(m.block[pl.level][idx(cx, cz)]).toBe(B_NONE);
  });
  it('pushOffPallet moves a body off the fallen pallet to the nearer side', () => {
    const m = buildMap(1), pl = m.pallets[0], [cx, cz] = pl.cells[0];
    const b = { x: cx + 0.5, z: cz + 0.4 }, c = { x: cx + 0.4, z: cz + 0.5 };
    pushOffPallet(pl, pl.alongX ? b : c, 0.3);
    if (pl.alongX) expect(b.z).toBeCloseTo(cz - 0.32); else expect(c.x).toBeCloseTo(cx - 0.32);
    expect(underPallet(pl, { x: cx + 0.5, y: pl.level * H, z: cz + 0.5 })).toBe(true);
    expect(underPallet(pl, { x: cx + 5, y: pl.level * H, z: cz + 5 })).toBe(false);
    const t = palletVaultTarget(pl, { x: cx + 0.5, z: cz + 0.5 });
    expect(Math.hypot(t.x - (cx + 0.5), t.z - (cz + 0.5))).toBeCloseTo(1);
  });
  it('stepSkill: pressing inside the zone is good, never pressing is a fail at the end of the turn', () => {
    const s = newSkill(rng(3));
    let r = stepSkill(s, 0.6, true); // still the warning: a press does nothing
    expect(r).toBeNull(); expect(s.phase).toBe('run');
    const inZone = (s.zone + s.len / 2) * 1.1;
    r = stepSkill(s, inZone, true);
    expect(r).toBe('good');
    const s2 = newSkill(rng(4)); stepSkill(s2, 0.6, false);
    let out: string | null = null;
    for (let k = 0; k < 200 && !out; k++) out = stepSkill(s2, 0.01, false);
    expect(out).toBe('fail');
  });
  it('fireGun with empty barrels starts a reload when there are spare shells', () => {
    const v = inv();
    expect(fireGun(v.gun)).toBe('shot'); expect(v.gun.loaded).toBe(BARRELS - 1);
    expect(fireGun(v.gun)).toBeNull(); // cooling down
    v.gun.cooldown = 0; v.gun.loaded = 0;
    expect(fireGun(v.gun)).toBe('reload'); expect(v.gun.reloading).toBeGreaterThan(0);
    let r: string | null = null;
    for (let k = 0; k < 100 && r !== 'reloaded'; k++) r = stepGun(v.gun, 0.05, false);
    expect(r).toBe('reloaded'); expect(v.gun.loaded).toBe(BARRELS);
    v.gun.loaded = 0; v.gun.reserve = 0;
    expect(fireGun(v.gun)).toBe('dry');
  });
});
