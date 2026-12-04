import { describe, it, expect } from 'vitest';
import { Game, noInput, Input } from './game';
import { surface, H } from './map';
import { Monster } from './monster';

const mk = () => { const g = new Game(1, { skillChecks: false, hands: false, twisted: false }); g.monster.update = () => {}; const heard: number[] = []; g.monster.hear = (n) => { heard.push(n.radius); }; return { g, heard }; };
const step = (g: Game, secs: number, inp: Partial<Input> = {}) => { const i = { ...noInput(), ...inp }; for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...i, yaw: inp.yaw ?? g.player.yaw }); i.firePressed = false; i.reloadPressed = false; } };

describe('escopeta', () => {
  it('começa com 2 no cano e 10 de reserva (12 tiros)', () => {
    const { g } = mk(); expect(g.gun.loaded).toBe(2); expect(g.gun.reserve).toBe(10);
  });
  it('dois tiros esvaziam o cano; o tiro faz barulho de 35 m', () => {
    const { g, heard } = mk();
    step(g, 0.05, { firePressed: true }); expect(g.gun.loaded).toBe(1);
    step(g, 0.3, {}); step(g, 0.05, { firePressed: true }); expect(g.gun.loaded).toBe(0);
    expect(heard.filter((r) => r === 35).length).toBe(2);
    expect(g.events.filter((e) => e.type === 'shot').length).toBe(2);
  });
  it('recarregar leva 1 s e enche os 2 canos tirando da reserva', () => {
    const { g } = mk(); g.gun.loaded = 0;
    step(g, 0.05, { reloadPressed: true }); expect(g.gun.reloading).toBeGreaterThan(0);
    step(g, 0.85); expect(g.gun.loaded).toBe(0);
    step(g, 0.15); expect(g.gun.loaded).toBe(2); expect(g.gun.reserve).toBe(8);
  });
  it('atirar sem nada no cano recarrega; sem reserva, clique seco', () => {
    const { g } = mk(); g.gun.loaded = 0; g.gun.reserve = 1;
    step(g, 0.05, { firePressed: true }); step(g, 1.1); expect(g.gun.loaded).toBe(1); expect(g.gun.reserve).toBe(0);
    step(g, 0.05, { firePressed: true }); step(g, 0.3); step(g, 0.05, { firePressed: true }); step(g, 1.1);
    expect(g.gun.loaded).toBe(0); expect(g.events.some((e) => e.type === 'dryFire')).toBe(true);
  });
  it('não atira enquanto recarrega', () => {
    const { g } = mk(); g.gun.loaded = 1;
    step(g, 0.05, { reloadPressed: true }); step(g, 0.05, { firePressed: true }); expect(g.gun.loaded).toBe(1);
  });
  it('toda busca dá +1 cartucho além do item', () => {
    const { g } = mk(); const c = g.map.containers.find((q) => q.loot === null)!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (surface(g.map, c.cx + 0.5 + dx, c.cz + 0.5 + dz, c.level * H) !== null) {
      g.player.x = c.cx + 0.5 + dx * 0.95; g.player.z = c.cz + 0.5 + dz * 0.95; g.player.y = c.level * H; g.player.yaw = Math.atan2(dx, dz); break;
    }
    const before = g.gun.reserve; step(g, 2.7, { interact: true });
    expect(c.searched).toBe(true); expect(g.gun.reserve).toBe(before + 1);
  });
});

describe('escopeta: atordoamento', () => {
  it('um tiro não encurta um atordoamento mais longo do Carniceiro', () => {
    const { g } = mk(), m = g.monster, p = g.player;
    m.update = Monster.prototype.update.bind(m);
    m.x = p.x - Math.sin(p.yaw) * 3; m.z = p.z - Math.cos(p.yaw) * 3; m.y = p.y;
    if (!g.nav.los(p, m)) return;
    m.stun(2); step(g, 0.1); step(g, 0.05, { firePressed: true }); step(g, 1.5);
    expect(m.state).toBe('stunned');
  });
  it('à queima-roupa só acerta o que está na frente', () => {
    const { g } = mk(), p = g.player;
    expect(g.shotDamage(p.x + Math.sin(p.yaw) * 0.5, p.z + Math.cos(p.yaw) * 0.5, p.y)).toBe(0);
  });
});
