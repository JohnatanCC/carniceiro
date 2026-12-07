import { describe, it, expect, beforeEach } from 'vitest';
import { Game, noInput, Input } from './game';
import { H, idx, surface } from './map';
import { TWISTED_HP, KO_TIME, type Twisted } from './twisted';
import { TSTATES } from './match';

let SEED = 1, WHO = 0;
const mk = () => { const g = new Game(SEED, { skillChecks: false, hands: false }); g.monster.update = () => {}; g.monster.hear = () => {}; return g; };
const step = (g: Game, secs: number, inp: Partial<Input> = {}) => { for (let t = 0; t < secs - 1e-9; t += 0.05) g.update(0.05, { ...noInput(), ...inp, yaw: inp.yaw ?? g.player.yaw }); };
/** Puts the player d metres from e on open floor (same level), facing it; the other enemies are knocked out far away. */
const near = (g: Game, e: Twisted, d: number) => {
  for (const o of g.twisted.list) if (o !== e) { o.state = 'down'; o.t = -1e9; }
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2, x = e.x + Math.sin(ang) * d, z = e.z + Math.cos(ang) * d;
    let ok = true; for (let k = 0; k <= 10; k++) { const f = k / 10; if (surface(g.map, e.x + (x - e.x) * f, e.z + (z - e.z) * f, e.y) === null) ok = false; }
    if (ok && g.nav.los({ x, y: e.y, z }, e)) { g.player.x = x; g.player.z = z; g.player.y = e.y; g.player.yaw = Math.atan2(x - e.x, z - e.z); return; }
  }
  throw new Error('sem lugar livre');
};
const dist = (g: Game, e: Twisted) => Math.hypot(g.player.x - e.x, g.player.z - e.z);

describe('Retorcido: onde dorme', () => {
  it('8 no total, 4 por andar, cada um numa sala diferente, longe das portas e do início', () => {
    const g = mk(), l = g.twisted.list;
    expect(l.length).toBe(8);
    for (const lv of [0, 1]) expect(l.filter((e) => Math.round(e.y / H) === lv).length).toBe(4);
    const rooms = l.map((e) => g.map.zoneOf[Math.round(e.y / H)][idx(Math.floor(e.x), Math.floor(e.z))]);
    expect(new Set(rooms).size).toBe(8);
    for (const [k, e] of l.entries()) {
      const z = g.map.zones[rooms[k]]; expect(z.kind).toBe('room');
      for (const d of z.doors) expect(Math.hypot(d.cx + 0.5 - e.x, d.cz + 0.5 - e.z)).toBeGreaterThanOrEqual(2);
      expect(Math.hypot(e.x - g.map.spawn.x, e.z - g.map.spawn.z) >= 8 || e.y > 1).toBe(true);
      expect(e.state).toBe('asleep'); expect(e.hp).toBe(TWISTED_HP);
    }
  });
  it('salas sorteadas mudam com a semente', () => {
    const a = new Game(1).twisted.list.map((e) => `${e.x},${e.z}`).join(), b = new Game(2).twisted.list.map((e) => `${e.x},${e.z}`).join();
    expect(a).not.toBe(b);
  });
});

describe.each([[1, 0], [2, 5], [3, 2], [4, 6]])('Retorcido: comportamento (semente %i, nº %i)', (seed, who) => {
  beforeEach(() => { SEED = seed; WHO = who; });
  it('acorda com o jogador a 4 m andando, e depois persegue', () => {
    const g = mk(), e = g.twisted.list[WHO];
    near(g, e, 5); step(g, 0.5, {}); expect(e.state).toBe('asleep');
    near(g, e, 3.5); step(g, 0.1, {}); expect(e.state).toBe('waking');
    expect(g.events.some((v) => v.type === 'twistedWake')).toBe(true);
    const d0 = dist(g, e); step(g, 1.3, {}); expect(['chase', 'windup', 'lunge']).toContain(e.state); expect(dist(g, e)).toBeLessThan(d0);
  });
  it('agachado a 3 m não acorda; a 1,5 m acorda', () => {
    const g = mk(), e = g.twisted.list[WHO];
    near(g, e, 3); step(g, 0.5, { sneak: true }); expect(e.state).toBe('asleep');
    near(g, e, 1.5); step(g, 0.1, { sneak: true }); expect(e.state).toBe('waking');
  });
  it('um tiro a até 20 m acorda quem dorme', () => {
    const g = mk(), e = g.twisted.list[WHO]; near(g, e, 6);
    step(g, 0.05, { firePressed: true, yaw: g.player.yaw + Math.PI }); step(g, 0.1);
    expect(e.state).toBe('waking');
  });
  it('perseguindo, chega perto e dá o bote: 1 barra', () => {
    const g = mk(), e = g.twisted.list[WHO]; near(g, e, 5); e.state = 'chase';
    step(g, 4, {});
    expect(g.player.hp).toBe(3);
  });
  it('levou tiro: recua, fica desviando a 3–5 m e dá o bote quando a arma está vazia', () => {
    const g = mk(), e = g.twisted.list[WHO]; near(g, e, 3); e.state = 'chase';
    const yaw = Math.atan2(-(e.x - g.player.x), -(e.z - g.player.z));
    step(g, 0.05, { firePressed: true, yaw });
    expect(e.hp).toBe(TWISTED_HP - 24); expect(e.state).toBe('recoil');
    const d0 = dist(g, e); step(g, 0.6, { yaw }); expect(dist(g, e)).toBeGreaterThan(d0 + 0.5);
    step(g, 0.3, { yaw }); expect(e.state).toBe('dodge');
    g.gun.loaded = 0; g.gun.reserve = 0; step(g, 0.3, { yaw });
    expect(['windup', 'lunge']).toContain(e.state);
  });
  it('40 de dano: nocauteado; levanta 2 min depois com vida cheia', () => {
    const g = mk(), e = g.twisted.list[WHO]; near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 40); expect(e.state).toBe('down');
    expect(g.events.some((v) => v.type === 'twistedDown')).toBe(true);
    g.player.x = g.map.spawn.x; g.player.z = g.map.spawn.z; g.player.y = 0;
    step(g, KO_TIME - 1); expect(e.state).toBe('down');
    step(g, 2); expect(e.state).not.toBe('down'); expect(e.hp).toBe(TWISTED_HP);
  });
});

describe('Retorcido: correções da revisão', () => {
  /** two free points 2 m apart on floor 0 that see each other but have something low (desk, window, pallet) between them */
  const blockedPair = (g: Game, gap = 2) => {
    for (const z of g.map.zones) if (z.level === 0) for (const i of z.free) {
      const a = { x: (i % 64) + 0.5, y: 0, z: Math.floor(i / 64) + 0.5 };
      for (const [dx, dz] of [[gap, 0], [0, gap], [-gap, 0], [0, -gap]]) {
        const b = { x: a.x + dx, y: 0, z: a.z + dz };
        if (g.nav.node(b.x, b.z, 0) < 0 || g.nav.cost(g.nav.node(b.x, b.z, 0)) === Infinity || surface(g.map, b.x, b.z, 0) === null) continue;
        if (g.nav.los(a, b) && !g.nav.walkLine(a, b)) return [a, b];
      }
    }
    throw new Error('nenhum par');
  };
  it('não dá o bote por cima de carteira/janela: contorna', () => {
    const g = mk(), e = g.twisted.list[0];
    for (const o of g.twisted.list) if (o !== e) { o.state = 'down'; o.t = -1e9; }
    const [a, b] = blockedPair(g);
    e.x = a.x; e.z = a.z; e.y = 0; e.state = 'chase'; g.player.x = b.x; g.player.z = b.z; g.player.y = 0;
    step(g, 0.6);
    expect(g.events.some((v) => v.type === 'twistedLunge')).toBe(false);
  });
  it('não ceifa por cima de carteira/janela/barricada: a 1,5 m, com algo baixo no meio, ele contorna', () => {
    const g = mk(), e = g.twisted.list[0];
    for (const o of g.twisted.list) if (o !== e) { o.state = 'down'; o.t = -1e9; }
    const [a, b] = blockedPair(g, 1.5), hp = g.player.hp;
    e.x = a.x; e.z = a.z; e.y = 0; e.state = 'chase'; g.player.x = b.x; g.player.z = b.z; g.player.y = 0;
    step(g, 0.05);   // from where he stands he may not cut (going round, he may)
    expect(e.state).toBe('chase'); expect(g.events.some((v) => v.type === 'twistedSlash')).toBe(false); expect(g.player.hp).toBe(hp);
  });
  it('desviando, se o jogador se afasta ele volta a perseguir', () => {
    const g = mk(), e = g.twisted.list[0]; near(g, e, 4); e.state = 'dodge'; e.t = 0; e.dodgeFor = 99;
    near(g, e, 8); step(g, 0.3);
    expect(e.state).toBe('chase');
  });
  it('não atravessa barricada derrubada', () => {
    const g = mk();
    for (const o of g.twisted.list) { o.state = 'down'; o.t = -1e9; }
    const e = g.twisted.list[0], pl = g.map.pallets.find((q) => q.level === 0)!;
    (g as unknown as { dropPallet(p: unknown): void }).dropPallet(pl);
    const [cx, cz] = pl.cells[0], k = pl.alongX ? [0, 1] : [1, 0];
    e.state = 'chase'; e.x = cx + 0.5 - k[0] * 4; e.z = cz + 0.5 - k[1] * 4; e.y = 0;
    g.player.x = cx + 0.5 + k[0] * 4; g.player.z = cz + 0.5 + k[1] * 4; g.player.y = 0; g.player.invuln = 99;
    for (let t = 0; t < 3; t += 0.05) { step(g, 0.05); expect(pl.cells.some(([x, z]) => x === Math.floor(e.x) && z === Math.floor(e.z)), `${e.x},${e.z}`).toBe(false); }
  });
});

describe('Retorcido: ceifada', () => {
  const close = (state: Twisted['state'] = 'chase') => { const g = mk(), e = g.twisted.list[WHO]; near(g, e, 1.4); e.state = state; e.t = 0; e.dodgeFor = 3; e.flip = 1; return { g, e }; };
  it('perseguindo a menos de 1,8 m ele ceifa: avisa, e só 0,35 s depois tira 1 barra; depois se recupera', () => {
    const { g, e } = close(); const hp = g.player.hp;
    step(g, 0.05); expect(e.state).toBe('ceifar'); expect(g.events.some((v) => v.type === 'twistedSlash')).toBe(true);
    step(g, 0.25); expect(g.player.hp).toBe(hp);
    step(g, 0.15); expect(g.player.hp).toBe(hp - 1); expect(g.events.some((v) => v.type === 'twistedHit')).toBe(true);
    step(g, 0.3); expect(e.state).toBe('recover');
    step(g, 0.5); expect(g.player.hp).toBe(hp - 1);
  });
  it('a mais de 1,8 m ele não ceifa', () => {
    const g = mk(), e = g.twisted.list[WHO]; near(g, e, 2.3); e.state = 'chase';
    step(g, 0.05); expect(e.state).not.toBe('ceifar');
  });
  it('quem sai do alcance antes do corte não leva dano, e ele se recupera mais depressa', () => {
    const { g, e } = close(); const hp = g.player.hp;
    step(g, 0.1); expect(e.state).toBe('ceifar');
    near(g, e, 3); step(g, 0.6);
    expect(g.player.hp).toBe(hp); expect(e.state).toBe('recover'); expect(e.left).toBeLessThan(1.5);
  });
  it('a mira trava antes do corte: quem passa para trás dele não leva dano', () => {
    const { g, e } = close(); const hp = g.player.hp;
    step(g, 0.2); expect(e.state).toBe('ceifar');
    g.player.x = e.x - Math.sin(e.yaw) * 1; g.player.z = e.z - Math.cos(e.yaw) * 1;
    step(g, 0.5); expect(g.player.hp).toBe(hp);
  });
  it('desviando, se o sonhador encosta, ele ceifa', () => {
    const { g, e } = close('dodge');
    step(g, 0.05); expect(e.state).toBe('ceifar');
  });
  it('um tiro no meio da ceifada o faz recuar sem cortar', () => {
    const { g, e } = close(); const hp = g.player.hp;
    step(g, 0.1); g.twisted.hurt(e, 5); expect(e.state).toBe('recoil');
    step(g, 0.5); expect(g.player.hp).toBe(hp);
  });
  it('se o alvo some no meio da ceifada (escondeu-se, foi pego), ele se recupera em vez de emendar outra', () => {
    const { g, e } = close();
    step(g, 0.1); expect(e.state).toBe('ceifar');
    (g as unknown as { targets(): unknown[] }).targets = () => [];
    step(g, 0.1); expect(e.state).toBe('recover'); expect(e.left).toBeGreaterThan(0.5);
  });
  it('na rede o estado novo entra no fim da lista (os índices antigos não mudam)', () => {
    expect(TSTATES.slice(0, 11)).toEqual(['asleep', 'waking', 'chase', 'recoil', 'dodge', 'windup', 'lunge', 'recover', 'down', 'rising', 'home']);
    expect(TSTATES[11]).toBe('ceifar');
  });
});
