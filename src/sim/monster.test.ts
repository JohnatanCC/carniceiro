import { describe, it, expect } from 'vitest';
import { Game, noInput } from './game';
import { H, zoneAt } from './map';
import { LOCKER_MAX } from './monster';

const mk = (seed = 1) => new Game(seed, { skillChecks: false });
const tick = (g: Game, secs: number, each?: () => void) => { for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...noInput(), yaw: g.player.yaw }); each?.(); } };
const toward = (g: Game, x: number, y: number, z: number) => { g.monster.state = 'patrol'; g.monster.path = [{ x, y, z }]; };
const put = (e: { x: number; y: number; z: number }, x: number, y: number, z: number) => { e.x = x; e.y = y; e.z = z; };

describe('Carniceiro', () => {
  it('vê o jogador em linha de visão e começa a perseguir em menos de 1 s', () => {
    const g = mk(); put(g.monster, 35.5, 0, 30.5); g.monster.yaw = 0; put(g.player, 35.5, 0, 40.5); toward(g, 35.5, 0, 39.5);
    tick(g, 1); expect(g.monster.chasing).toBe(true); expect(g.events.some((e) => e.type === 'chaseStart')).toBe(true);
  });
  it('não vê pelas costas nem através de parede', () => {
    const g = mk(); put(g.monster, 35.5, 0, 30.5); g.monster.yaw = Math.PI; put(g.player, 35.5, 0, 40.5);
    expect(g.monster.canSee()).toBe(false);
    g.monster.yaw = 0; put(g.player, 41.5, 0, 30.5); expect(g.monster.canSee()).toBe(false);
  });
  it('perde o jogador depois de 5 s sem vê-lo', () => {
    const g = mk(); put(g.monster, 35.5, 0, 30.5); put(g.player, 35.5, 0, 40.5); toward(g, 35.5, 0, 39.5); tick(g, 1);
    put(g.player, 4.5, H, 15.5); tick(g, 4.5); expect(g.monster.chasing).toBe(true);
    tick(g, 1.5); expect(g.monster.chasing).toBe(false); expect(g.events.some((e) => e.type === 'chaseEnd')).toBe(true);
  });
  it('alcança e fere: 4 → 2 barras; segundo golpe mata', () => {
    const g = mk(); put(g.monster, 35.5, 0, 34.5); put(g.player, 35.5, 0, 40.5); toward(g, 35.5, 0, 39.5);
    tick(g, 4); expect(g.player.hp).toBe(2);
    tick(g, 8); expect(g.status).toBe('dead');
  });
  it('armário: treme ao entrar, névoa aos 5 s, fora em no máximo 10 s', () => {
    const g = mk(); put(g.player, 4.5, H, 15.5);
    g.monster.hops = 2; g.monster.enterLocker(0, 99);
    expect(g.events.some((e) => e.type === 'lockerShake' && e.id === 0)).toBe(true);
    tick(g, 4.9); expect(g.monster.fog).toBe(false);
    tick(g, 0.2); expect(g.monster.fog).toBe(true); expect(g.events.some((e) => e.type === 'growlStart')).toBe(true);
    tick(g, LOCKER_MAX - 5.1 + 0.7); expect(['inLocker', 'exitLocker']).not.toContain(g.monster.state);
    expect(g.events.some((e) => e.type === 'growlStop')).toBe(true);
  });
  const exitTime = (locked: boolean) => {
    const g = mk(); const l = g.map.lockers[8]; // corredor sul, térreo
    put(g.player, 4.5, H, 15.5); g.monster.hops = 2; g.monster.enterLocker(l.id, 99); tick(g, 1.5);
    if (locked) { l.locked = true; l.lockUsed = true; }
    put(g.player, l.cx + 0.5 + l.dx * 2.5, 0, l.cz + 0.5 + l.dz * 2.5);
    let start = -1, end = -1;
    tick(g, 5, () => { if (start < 0 && g.monster.state === 'exitLocker') start = g.time; if (start >= 0 && end < 0 && g.monster.state !== 'exitLocker') end = g.time; });
    return { g, l, t: end - start };
  };
  it('jogador perto: sai com tudo em 0,5 s e persegue', () => {
    const { g, t } = exitTime(false); expect(t).toBeGreaterThan(0.4); expect(t).toBeLessThan(0.65); expect(g.monster.chasing).toBe(true);
  });
  it('armário trancado: +2,5 s para sair e a tranca é destruída', () => {
    const { g, l, t } = exitTime(true); expect(t).toBeGreaterThan(2.9); expect(t).toBeLessThan(3.15);
    expect(l.locked).toBe(false); expect(l.lockUsed).toBe(true); expect(g.events.some((e) => e.type === 'lockBreak')).toBe(true);
  });
  it('mexer no armário onde ele está: é agarrado', () => {
    const g = mk(); const l = g.map.lockers[8]; put(g.player, 4.5, H, 15.5); g.monster.hops = 2; g.monster.enterLocker(l.id, 99);
    put(g.player, l.cx + 0.5 + l.dx, 0, l.cz + 0.5 + l.dz); g.player.yaw = Math.atan2(l.dx, l.dz);
    g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true });
    expect(g.player.hp).toBe(2);
  });
  it('pegar chave: aparece perto, em armário ou no teto, nunca em cima do jogador', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = mk(seed); put(g.player, 41.5, 0, 15.5); g.monster.onKeyPicked();
      expect(['ceiling', 'inLocker']).toContain(g.monster.state);
      const d = Math.hypot(g.monster.x - g.player.x, g.monster.z - g.player.z);
      expect(d).toBeLessThanOrEqual(15); expect(d).toBeGreaterThanOrEqual(2.5); expect(g.monster.y).toBe(0);
    }
  });
  it('bote do teto: avisa, cai em 0,7 s e fere', () => {
    const g = mk(3); put(g.player, 41.5, 0, 15.5);
    let tries = 0; while (g.monster.state !== 'ceiling' && tries++ < 50) { g.monster.state = 'patrol'; g.monster.onCeiling = false; g.monster.onKeyPicked(); }
    expect(g.monster.state).toBe('ceiling'); expect(g.monster.onCeiling).toBe(true);
    tick(g, 1.2); expect(g.player.hp).toBe(4);
    put(g.player, g.monster.x + 0.5, 0, g.monster.z);
    tick(g, 0.1); expect(g.monster.state).toBe('dropping'); expect(g.events.some((e) => e.type === 'ceilingDrop')).toBe(true);
    tick(g, 0.8); expect(g.player.hp).toBe(2); expect(g.monster.onCeiling).toBe(false);
  });
  it('ouve barulho dentro do raio e vai investigar; fora do raio ignora', () => {
    const g = mk(); put(g.monster, 35.5, 0, 30.5); put(g.player, 4.5, H, 15.5); tick(g, 0.1);
    g.noise(35.5, 6.5, 0, 20, 'x'); expect(g.monster.state).not.toBe('investigate');
    g.noise(35.5, 20.5, 0, 28, 'glass'); expect(g.monster.state).toBe('investigate');
  });
  it('interesse cresce na zona onde vê o jogador', () => {
    const g = mk(); put(g.monster, 35.5, 0, 30.5); put(g.player, 35.5, 0, 40.5); toward(g, 35.5, 0, 39.5); tick(g, 1);
    const z = zoneAt(g.map, 35.5, 40.5, 0); expect(g.monster.interest[z]).toBeGreaterThan(0.3);
  });
  it('diretor: depois de 75 s sem tensão vai para perto, mas fora da vista', () => {
    const g = mk(); put(g.player, 23.5, 0, 42.5); put(g.monster, 30.5, H, 10.5); g.monster.state = 'patrol'; g.monster.path = [];
    g.monster.tension = 76; g.monster.noSight = 0; tick(g, 0.05);
    const end = g.monster.path[g.monster.path.length - 1];
    const d = Math.hypot(end.x - g.player.x, end.z - g.player.z);
    expect(d).toBeGreaterThan(7); expect(d).toBeLessThan(17); expect(g.nav.los(end, g.player)).toBe(false);
  });
  it('barricada derrubada: ele quebra em 2,2 s e continua', () => {
    const g = mk(); const pl = g.map.pallets[3]; // corredor leste térreo, z=27
    put(g.player, 35.5, 0, 28.6); g.player.yaw = 0; put(g.monster, 35.5, 0, 22.5); g.monster.yaw = 0;
    g.update(0.05, { ...noInput(), yaw: 0, interact: true, interactPressed: true }); expect(pl.state).toBe('down');
    put(g.player, 35.5, 0, 31.5); tick(g, 6); expect(pl.state).toBe('broken');
  });
  it('partida longa com jogador aleatório não quebra em 6 seeds', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = mk(seed); let yaw = 0;
      for (let i = 0; i < 20 * 240 && g.status === 'playing'; i++) {
        if (i % 40 === 0) yaw = (i * 0.37 + seed) % 6.28;
        g.update(0.05, { ...noInput(), yaw, mz: 1, run: i % 300 < 150, interact: i % 7 === 0, interactPressed: i % 50 === 0 });
        const m = g.monster; expect(Number.isFinite(m.x + m.y + m.z + g.player.x + g.player.z)).toBe(true);
      }
    }
  });
});
