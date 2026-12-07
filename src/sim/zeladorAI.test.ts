import { describe, it, expect } from 'vitest';
import { Game, noInput } from './game';
import { levelOf } from './map';
import { ESCOLA_VELHA } from './escolaVelha';
import { BURST_CHARGES, BURST_GAP, BURST_STEP, WIRE_SLOW_TIME } from './zelador';
import { SP_RUN } from './body';

const mk = (seed = 1) => new Game(seed, { skillChecks: false, hands: false, twisted: false, layout: ESCOLA_VELHA, pesadelo: 'zelador' });
const tick = (g: Game, secs: number, input: Partial<ReturnType<typeof noInput>> = {}, each?: () => void) => { for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...noInput(), yaw: g.player.yaw, ...input }); each?.(); } };
const M = (g: Game, k: string) => g.map.marks[k];
const at = (e: { x: number; y: number; z: number }, m: { x: number; y: number; z: number }, dz = 0) => { e.x = m.x; e.y = m.y; e.z = m.z + dz; };
const types = (g: Game) => new Set(g.events.map((e) => e.type));

describe('O Zelador no modo offline', () => {
  it('o jogo sem escolha é o do Carniceiro: sem arame', () => {
    const g = new Game(1, { skillChecks: false, layout: ESCOLA_VELHA });
    expect(g.monster.kind).toBe('carniceiro'); expect(g.monster.wire).toBeNull();
    tick(g, 20); expect(g.wires.wires.length).toBe(0);
  });
  it('ronda arrastando a espada: deixa rastro, não tem passos, nunca entra em armário nem sobe no teto', () => {
    const g = mk(); at(g.player, M(g, 'longe2'));
    const seen = new Set<string>(), ev = new Set<string>();
    tick(g, 150, {}, () => { seen.add(g.monster.state); for (const e of g.events) ev.add(e.type); g.events.length = 0; g.player.hp = 4; });
    for (const s of ['toLocker', 'inLocker', 'exitLocker', 'ceiling', 'dropping']) expect(seen.has(s), s).toBe(false);
    expect(ev.has('mstep')).toBe(false); expect(ev.has('lockerShake')).toBe(false);
    expect(g.wires.wires.length).toBeGreaterThan(5);
  });
  it('pegar uma chave não o põe num armário: ele vem andando', () => {
    const g = mk(); at(g.player, M(g, 'corr_b')); at(g.monster, M(g, 'corr_a'), 6); g.monster.yaw = Math.PI;
    g.monster.onKeyPicked();
    expect(g.monster.state).toBe('investigate'); expect(types(g).has('lockerShake')).toBe(false);
  });
  it('o jogador que pisa no arame faz barulho e anda a metade por 0,6 s', () => {
    const g = mk(); at(g.player, M(g, 'corr_b')); at(g.monster, M(g, 'longe2')); g.monster.path = []; g.monster.state = 'wait';
    const p = g.player; p.yaw = 0;
    for (let k = 0; k < 3; k++) g.wires.lay(levelOf(p.y), Math.floor(p.x), Math.floor(p.z) - 1 - k);
    const z0 = p.z; tick(g, 0.4, { mz: 1, run: true }); const free = z0 - p.z;
    expect(types(g).has('wire')).toBe(true); expect(g.slow).toBeGreaterThan(0);
    const z1 = p.z; tick(g, 0.4, { mz: 1, run: true });
    expect(z1 - p.z).toBeLessThan(SP_RUN * 0.4 * 0.7); expect(free).toBeGreaterThan(0.5);
    tick(g, WIRE_SLOW_TIME + 0.5); expect(g.slow).toBe(0);
  });
  it('agachado, passa pelo arame em silêncio', () => {
    const g = mk(); at(g.player, M(g, 'corr_b')); at(g.monster, M(g, 'longe2')); g.monster.path = []; g.monster.state = 'wait';
    const p = g.player; p.yaw = 0;
    for (let k = 0; k < 3; k++) g.wires.lay(levelOf(p.y), Math.floor(p.x), Math.floor(p.z) - 1 - k);
    tick(g, 1.5, { mz: 1, sneak: true });
    expect(types(g).has('wire')).toBe(false);
  });
  it('perseguindo com o jogador à vista entre 4 e 14 m, solta a rajada: gasta uma carga, o arame corre e corta quem está no caminho', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); g.monster.yaw = 0; at(g.player, M(g, 'corr_b'));
    const d = Math.hypot(g.player.x - g.monster.x, g.player.z - g.monster.z);
    expect(d).toBeGreaterThan(4); expect(d).toBeLessThan(14);
    g.monster.state = 'patrol'; g.monster.path = [{ x: g.player.x, y: 0, z: g.player.z - 1 }];
    let fired = -1, t = 0;
    tick(g, 3, {}, () => { t += 0.05; if (fired < 0 && g.events.some((e) => e.type === 'wireBurst')) fired = t; });
    expect(fired).toBeGreaterThan(0); expect(g.monster.wire!.charges).toBe(BURST_CHARGES - 1); expect(g.monster.wire!.gap).toBeGreaterThan(0);
    tick(g, d * BURST_STEP + 0.5);
    expect(types(g).has('wireUp')).toBe(true); expect(g.player.hp).toBeLessThan(4);
    expect(g.wires.wires.some((w) => w.red)).toBe(true);
  });
  it('sem cargas não solta', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); g.monster.yaw = 0; at(g.player, M(g, 'corr_b')); g.monster.wire!.charges = 0;
    g.monster.state = 'patrol'; g.monster.path = [{ x: g.player.x, y: 0, z: g.player.z - 1 }];
    tick(g, 3, {}, () => { g.player.hp = 4; g.player.invuln = 1; at(g.player, M(g, 'corr_b')); at(g.monster, M(g, 'corr_a')); });
    expect(g.monster.chasing).toBe(true); expect(g.events.some((e) => e.type === 'wireBurst')).toBe(false);
  });
  it('entre duas rajadas espera os 4 s e não passa das duas cargas', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a')); g.monster.yaw = 0; at(g.player, M(g, 'corr_b'));
    g.monster.state = 'patrol'; g.monster.path = [{ x: g.player.x, y: 0, z: g.player.z - 1 }];
    const times: number[] = []; let t = 0, n = 0;
    tick(g, 12, {}, () => {
      t += 0.05; g.player.hp = 4; g.player.invuln = 1; at(g.player, M(g, 'corr_b')); at(g.monster, M(g, 'corr_a'));   // both held where they stand
      const c = g.events.filter((e) => e.type === 'wireBurst').length; if (c > n) { n = c; times.push(t); }
    });
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(BURST_GAP - 0.06);
    expect(times.length).toBeLessThanOrEqual(3);   // two charges, and one more that came back in 12 s
  });
  it('o golpe de perto fere como o do Carniceiro', () => {
    const g = mk(); at(g.monster, M(g, 'corr_a'), 4); at(g.player, M(g, 'corr_b')); g.monster.wire!.charges = 0;
    g.monster.state = 'patrol'; g.monster.path = [{ x: g.player.x, y: 0, z: g.player.z - 1 }];
    tick(g, 6); expect(g.player.hp).toBeLessThanOrEqual(2);
  });
});
