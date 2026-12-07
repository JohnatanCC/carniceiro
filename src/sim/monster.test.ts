import { describe, it, expect } from 'vitest';
import { Game, noInput } from './game';
import { zoneAt, B_RUBBLE } from './map';
import { LOCKER_MAX } from './monster';
import { ESCOLA_VELHA } from './escolaVelha';

/** the old school: these tests stand on its corridors and lockers */
const mk = (seed = 1) => new Game(seed, { skillChecks: false, layout: ESCOLA_VELHA });
const tick = (g: Game, secs: number, each?: () => void) => { for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...noInput(), yaw: g.player.yaw }); each?.(); } };
const toward = (g: Game, x: number, y: number, z: number) => { g.monster.state = 'patrol'; g.monster.path = [{ x, y, z }]; };
const M = (g: Game, k: string) => g.map.marks[k];
const at = (e: { x: number; y: number; z: number }, m: { x: number; y: number; z: number }, dz = 0) => { e.x = m.x; e.y = m.y; e.z = m.z + dz; };
const corrLocker = (g: Game) => g.map.lockers.find((l) => l.level === 0 && g.map.zones[g.map.zoneOf[0][l.cx + l.dx + (l.cz + l.dz) * 64]]?.kind === 'corridor')!;
const put = (e: { x: number; y: number; z: number }, x: number, y: number, z: number) => { e.x = x; e.y = y; e.z = z; };

describe('Carniceiro', () => {
  it('vê o jogador em linha de visão e começa a perseguir em menos de 1 s', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); g.monster.yaw = 0; at(g.player, M(g, 'corr_b')); toward(g, M(g, 'corr_b').x, 0, M(g, 'corr_b').z - 1);
    tick(g, 1); expect(g.monster.chasing).toBe(true); expect(g.events.some((e) => e.type === 'chaseStart')).toBe(true);
  });
  it('não vê pelas costas nem através de parede', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); g.monster.yaw = Math.PI; at(g.player, M(g, 'corr_b'));
    expect(g.monster.canSee()).toBe(false);
    g.monster.yaw = 0; at(g.player, M(g, 'corr_lado')); expect(g.monster.canSee()).toBe(false);
  });
  it('perde o jogador depois de 5 s sem vê-lo', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'corr_b')); toward(g, M(g, 'corr_b').x, 0, M(g, 'corr_b').z - 1); tick(g, 1);
    at(g.player, M(g, 'longe2')); tick(g, 4.5); expect(g.monster.chasing).toBe(true);
    tick(g, 1.5); expect(g.monster.chasing).toBe(false); expect(g.events.some((e) => e.type === 'chaseEnd')).toBe(true);
  });
  it('alcança e fere: 4 → 2 barras; segundo golpe mata', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a'), 4); at(g.player, M(g, 'corr_b')); toward(g, M(g, 'corr_b').x, 0, M(g, 'corr_b').z - 1);
    tick(g, 4); expect(g.player.hp).toBe(2);
    tick(g, 8); expect(g.status).toBe('dead');
  });
  it('armário: treme ao entrar, névoa aos 5 s, fora em no máximo 10 s', () => {
    const g = mk(); at(g.player, M(g, 'longe2'));
    g.monster.hops = 2; g.monster.enterLocker(0, 99);
    expect(g.events.some((e) => e.type === 'lockerShake' && e.id === 0)).toBe(true);
    tick(g, 4.9); expect(g.monster.fog).toBe(false);
    tick(g, 0.2); expect(g.monster.fog).toBe(true); expect(g.events.some((e) => e.type === 'growlStart')).toBe(true);
    tick(g, LOCKER_MAX - 5.1 + 0.7); expect(['inLocker', 'exitLocker']).not.toContain(g.monster.state);
    expect(g.events.some((e) => e.type === 'growlStop')).toBe(true);
  });
  const exitTime = (locked: boolean) => {
    const g = mk(); const l = corrLocker(g);
    at(g.player, M(g, 'longe2')); g.monster.hops = 2; g.monster.enterLocker(l.id, 99); tick(g, 1.5);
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
    const g = mk(); const l = corrLocker(g); at(g.player, M(g, 'longe2')); g.monster.hops = 2; g.monster.enterLocker(l.id, 99);
    put(g.player, l.cx + 0.5 + l.dx, 0, l.cz + 0.5 + l.dz); g.player.yaw = Math.atan2(l.dx, l.dz);
    g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true });
    expect(g.player.hp).toBe(2);
  });
  it('pegar chave: aparece perto, em armário ou no teto, nunca em cima do jogador', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = mk(seed); at(g.player, M(g, 'perto_chave')); g.monster.onKeyPicked();
      expect(['ceiling', 'inLocker']).toContain(g.monster.state);
      const d = Math.hypot(g.monster.x - g.player.x, g.monster.z - g.player.z);
      expect(d).toBeLessThanOrEqual(19); expect(d).toBeGreaterThanOrEqual(2.5); expect(g.monster.y).toBe(0);
    }
  });
  it('bote do teto: avisa, cai em 0,7 s e fere', () => {
    const g = mk(3); at(g.player, M(g, 'perto_chave'));
    let tries = 0; while (g.monster.state !== 'ceiling' && tries++ < 50) { g.monster.state = 'patrol'; g.monster.onCeiling = false; g.monster.onKeyPicked(); }
    expect(g.monster.state).toBe('ceiling'); expect(g.monster.onCeiling).toBe(true);
    tick(g, 1.2); expect(g.player.hp).toBe(4);
    put(g.player, g.monster.x + 0.5, 0, g.monster.z);
    tick(g, 0.1); expect(g.monster.state).toBe('dropping'); expect(g.events.some((e) => e.type === 'ceilingDrop')).toBe(true);
    tick(g, 0.8); expect(g.player.hp).toBe(2); expect(g.monster.onCeiling).toBe(false);
  });
  it('ouve barulho dentro do raio e vai investigar; fora do raio ignora', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'longe2')); tick(g, 0.1);
    const a = M(g, 'corr_a');
    g.noise(a.x, a.z - 24, 0, 20, 'x'); expect(g.monster.state).not.toBe('investigate');
    g.noise(a.x, a.z - 10, 0, 28, 'glass'); expect(g.monster.state).toBe('investigate');
  });
  it('interesse cresce na zona onde vê o jogador', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'corr_b')); toward(g, M(g, 'corr_b').x, 0, M(g, 'corr_b').z - 1); tick(g, 1);
    const b = M(g, 'corr_b'), z = zoneAt(g.map, b.x, b.z, 0); expect(g.monster.interest[z]).toBeGreaterThan(0.3);
  });
  it('diretor: depois de 75 s sem tensão vai para perto, mas fora da vista', () => {
    const g = mk(); at(g.player, M(g, 'spawn')); at(g.monster, M(g, 'monsterSpawn')); g.monster.state = 'patrol'; g.monster.path = [];
    g.monster.tension = 76; g.monster.noSight = 0; tick(g, 0.05);
    const end = g.monster.path[g.monster.path.length - 1];
    const d = Math.hypot(end.x - g.player.x, end.z - g.player.z);
    expect(d).toBeGreaterThan(9); expect(d).toBeLessThan(21); expect(g.nav.los(end, g.player)).toBe(false);
  });
  describe('barricada derrubada (contorna ou quebra)', () => {
    // canto noroeste: barricada ao longo de X entre o bloco e a parede do pátio; jogador ao sul, Carniceiro ao norte
    const setup = (seed = 1) => {
      const g = mk(seed); const pl = g.map.pallets.find((q) => q.level === 0 && q.alongX)!; const [cx, cz] = pl.cells[0];
      put(g.player, cx + 0.5, 0, cz + 1.4); g.player.yaw = 0; put(g.monster, cx + 0.5, 0, cz - 1.4); g.monster.yaw = 0;
      g.update(0.05, { ...noInput(), yaw: 0, interact: true, interactPressed: true }); expect(pl.state).toBe('down');
      return { g, pl, cx, cz };
    };
    it('jogador colado do outro lado: ele contorna', () => {
      const { g, pl } = setup(); let broke = false;
      tick(g, 3, () => { if (g.monster.state === 'breaking') broke = true; });
      expect(broke).toBe(false); expect(pl.state).toBe('down'); expect(g.monster.palletRounds.get(pl.id)).toBe(1);
    });
    it('depois de 2 voltas na mesma perseguição, quebra em 2,2 s', () => {
      const { g, pl } = setup(); g.monster.palletRounds.set(pl.id, 2);
      tick(g, 4); expect(pl.state).toBe('broken');
    });
    it('fim da perseguição zera o contador', () => {
      const { g, pl } = setup(); tick(g, 0.5); expect(g.monster.chasing).toBe(true);
      g.monster.palletRounds.set(pl.id, 2); at(g.player, M(g, 'longe2')); tick(g, 6);
      expect(g.monster.chasing).toBe(false); expect(g.monster.palletRounds.size).toBe(0);
    });
    it('volta fechada no meio do contorno: ele não congela, volta a quebrar', () => {
      const { g, pl, cz } = setup(); tick(g, 0.6); expect(g.monster.avoidingPallet()).toBe(pl.id);
      for (let x = 16; x <= 21; x++) g.map.block[0][x + (cz + 2) * 64] = B_RUBBLE; // fecha o caminho em volta do bloco
      let broke = false; tick(g, 1.5, () => { if (g.monster.state === 'breaking') broke = true; });
      expect(broke).toBe(true);
    });
    it('jogador pula para o lado dele: ele decide de novo', () => {
      const { g, pl, cx, cz } = setup(); tick(g, 0.6); expect(g.monster.avoidingPallet()).toBe(pl.id);
      put(g.player, g.monster.x, 0, g.monster.z < cz ? cz - 1.4 : cz + 1.4); put(g.player, cx + 1.5, 0, g.player.z);
      tick(g, 1); expect(g.monster.avoidingPallet()).toBe(-1);
    });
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
