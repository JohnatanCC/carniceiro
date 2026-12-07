import { describe, it, expect } from 'vitest';
import { Game, noInput, MAX_HP, type GameOpts } from './game';
import { H } from './map';
import { ESCOLA_VELHA } from './escolaVelha';
import { PESADELO_GOLPE, TELEPORTE_DIST, TELEPORTE_RECARGA, LUZES_ACESAS } from './dificuldade';

const mk = (o: GameOpts = {}) => new Game(1, { skillChecks: false, hands: false, twisted: false, layout: ESCOLA_VELHA, ...o });
const tick = (g: Game, secs: number, each?: () => void) => { for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...noInput(), yaw: g.player.yaw }); each?.(); } };
const at = (e: { x: number; y: number; z: number }, m: { x: number; y: number; z: number }, dz = 0) => { e.x = m.x; e.y = m.y; e.z = m.z + dz; };
const M = (g: Game, k: string) => g.map.marks[k];
/** puts him in a chase (as if he had just seen the dreamer) */
const chase = (g: Game) => (g.monster as unknown as { startChase(): void }).startChase();
const nearestLocker = (g: Game) => {
  const p = g.player;
  return [...g.map.lockers].sort((a, b) => Math.hypot(a.cx + 0.5 + a.dx - p.x, a.level * H - p.y, a.cz + 0.5 + a.dz - p.z) - Math.hypot(b.cx + 0.5 + b.dx - p.x, b.level * H - p.y, b.cz + 0.5 + b.dz - p.z))[0];
};
const teleports = (g: Game) => g.events.filter((e) => e.type === 'pesTeleporte');

describe('Dificuldade Pesadelo', () => {
  it('normal é o padrão; os números do modo', () => {
    expect(mk().dificuldade).toBe('normal');
    expect(mk({ dificuldade: 'pesadelo' }).dificuldade).toBe('pesadelo');
    expect(PESADELO_GOLPE).toBe(4); expect(TELEPORTE_DIST).toBe(24); expect(TELEPORTE_RECARGA).toBe(20);
  });
  it('o golpe do Carniceiro tira 4 barras (todas): um golpe mata', () => {
    const g = mk({ dificuldade: 'pesadelo' }); expect(g.player.hp).toBe(MAX_HP);
    at(g.monster, M(g, 'corr_a'), 4); at(g.player, M(g, 'corr_b')); g.monster.state = 'patrol'; g.monster.path = [{ x: M(g, 'corr_b').x, y: 0, z: M(g, 'corr_b').z - 1 }];
    tick(g, 4); expect(g.status).toBe('dead');
  });
  it('no normal o mesmo golpe tira 2', () => {
    const g = mk();
    at(g.monster, M(g, 'corr_a'), 4); at(g.player, M(g, 'corr_b')); g.monster.state = 'patrol'; g.monster.path = [{ x: M(g, 'corr_b').x, y: 0, z: M(g, 'corr_b').z - 1 }];
    tick(g, 4); expect(g.player.hp).toBe(2);
  });
  it('o Zelador também tira 4 no Pesadelo', () => {
    const g = mk({ dificuldade: 'pesadelo', pesadelo: 'zelador' });
    g.damagePlayer(g.golpe, g.monster); expect(g.status).toBe('dead');
    expect(mk({ pesadelo: 'zelador' }).golpe).toBe(2);
  });
  it('a maioria das luzes está apagada (e só no Pesadelo)', () => {
    const n = mk(), p = mk({ dificuldade: 'pesadelo' });
    const acesas = (g: Game) => g.map.lamps.filter((l) => l.power > 0).length;
    expect(acesas(n)).toBe(n.map.lamps.length);
    expect(p.map.lamps.length).toBe(n.map.lamps.length);   // the fittings are still there, dead
    expect(acesas(p)).toBeGreaterThan(0);
    expect(acesas(p) / p.map.lamps.length).toBeLessThan(0.5);
    expect(acesas(p) / p.map.lamps.length).toBeCloseTo(LUZES_ACESAS, 1);
  });
});

describe('Carniceiro no Pesadelo: o teleporte para o armário', () => {
  it('em perseguição, com o sonhador a 24 m ou mais, aparece no armário mais perto dele e sai ainda perseguindo', () => {
    const g = mk({ dificuldade: 'pesadelo' }); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'longe2'));
    const alvo = nearestLocker(g);
    chase(g); tick(g, 0.1);
    expect(teleports(g)).toHaveLength(1);
    expect(g.monster.lockerId).toBe(alvo.id);
    expect(g.events.some((e) => e.type === 'lockerShake' && e.id === alvo.id)).toBe(true);
    expect(g.monster.chasing).toBe(true);
    expect(g.events.some((e) => e.type === 'chaseEnd')).toBe(false);   // the chase music goes on
    tick(g, 1);
    expect(g.events.some((e) => e.type === 'lockerBurst' && e.id === alvo.id)).toBe(true);
    expect(g.monster.chasing).toBe(true);
  });
  it('recarga de 20 s: não usa de novo antes', () => {
    const g = mk({ dificuldade: 'pesadelo' }); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'longe2'));
    chase(g); tick(g, 0.1); expect(teleports(g)).toHaveLength(1);
    // he is thrown far again, still chasing, again and again until the 20 s are up
    tick(g, 19.5, () => { if (g.monster.state === 'chase' || g.monster.state === 'search' || g.monster.state === 'patrol') { at(g.monster, M(g, 'corr_a')); if (!g.monster.chasing) chase(g); else g.monster.state = 'chase'; } });
    expect(teleports(g)).toHaveLength(1);
    tick(g, 1, () => { at(g.monster, M(g, 'corr_a')); if (!g.monster.chasing) chase(g); });
    expect(teleports(g).length).toBeGreaterThanOrEqual(2);
  });
  it('perto (menos de 24 m) não teleporta', () => {
    const g = mk({ dificuldade: 'pesadelo' }); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'corr_b'));
    chase(g); tick(g, 2); expect(teleports(g)).toHaveLength(0);
  });
  it('fora de perseguição não teleporta', () => {
    const g = mk({ dificuldade: 'pesadelo' }); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'longe2'));
    g.monster.state = 'patrol'; tick(g, 2); expect(teleports(g)).toHaveLength(0);
  });
  it('no normal não teleporta; o Zelador não tem armários', () => {
    for (const o of [{}, { dificuldade: 'pesadelo' as const, pesadelo: 'zelador' as const }]) {
      const g = mk(o); at(g.monster, M(g, 'corr_a')); at(g.player, M(g, 'longe2'));
      chase(g); tick(g, 2); expect(teleports(g)).toHaveLength(0);
    }
  });
});
