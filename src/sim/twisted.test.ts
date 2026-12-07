import { describe, it, expect, beforeEach } from 'vitest';
import { Game, noInput, Input } from './game';
import { H, idx, surface } from './map';
import { TWISTED_HP, LAMINA_HP, FLEE_REST, REGEN, KO_TIME, CORNER_TIME, GIVE_UP, type Twisted } from './twisted';
import { TSTATES, twistedList } from './match';
import { ESCOLA_VELHA } from './escolaVelha';

let SEED = 1, WHO = 0;
/** the old school: a map that stays put while the school itself is redrawn (these test how they behave, not the map) */
const mk = () => { const g = new Game(SEED, { skillChecks: false, hands: false, layout: ESCOLA_VELHA }); g.monster.update = () => {}; g.monster.hear = () => {}; return g; };
/** the school itself, for where they sleep */
const mkEscola = () => new Game(SEED, { skillChecks: false, hands: false });
const step = (g: Game, secs: number, inp: Partial<Input> = {}) => { for (let t = 0; t < secs - 1e-9; t += 0.05) g.update(0.05, { ...noInput(), ...inp, yaw: inp.yaw ?? g.player.yaw }); };
/** Puts the player d metres from e on open floor (same level), facing it; the other enemies are knocked out far away. */
const near = (g: Game, e: Twisted, d: number, offDoor = false) => {
  for (const o of g.twisted.list) if (o !== e) { o.state = 'down'; o.t = -1e9; }
  // offDoor: from the side away from her room's doors, so the player does not stand in her way out
  const lv = Math.round(e.y / H), zone = g.map.zones[g.map.zoneOf[lv][idx(Math.floor(e.x), Math.floor(e.z))]];
  const toDoor = (a: number) => Math.min(99, ...(zone?.doors ?? []).map((q) => Math.hypot(e.x + Math.sin(a) * d - q.cx - 0.5, e.z + Math.cos(a) * d - q.cz - 0.5)));
  const order = [...Array(16).keys()].map((a) => (a / 16) * Math.PI * 2).sort((p, q) => (offDoor ? toDoor(q) - toDoor(p) : 0));
  for (const ang of order) {
    const x = e.x + Math.sin(ang) * d, z = e.z + Math.cos(ang) * d;
    let ok = true; for (let k = 0; k <= 10; k++) { const f = k / 10; if (surface(g.map, e.x + (x - e.x) * f, e.z + (z - e.z) * f, e.y) === null) ok = false; }
    if (ok && g.nav.los({ x, y: e.y, z }, e)) { g.player.x = x; g.player.z = z; g.player.y = e.y; g.player.yaw = Math.atan2(x - e.x, z - e.z); return; }
  }
  throw new Error('sem lugar livre');
};
const dist = (g: Game, e: Twisted) => Math.hypot(g.player.x - e.x, g.player.z - e.z);

describe('Retorcido: onde dorme', () => {
  it('8 no total, 4 por andar, cada um numa sala diferente, longe das portas e do início', () => {
    const g = mkEscola(), l = g.twisted.list;
    expect(l.length).toBe(8);
    for (const lv of [0, 1]) expect(l.filter((e) => Math.round(e.y / H) === lv).length).toBe(4);
    const rooms = l.map((e) => g.map.zoneOf[Math.round(e.y / H)][idx(Math.floor(e.x), Math.floor(e.z))]);
    expect(new Set(rooms).size).toBe(8);
    for (const [k, e] of l.entries()) {
      const z = g.map.zones[rooms[k]]; expect(z.kind).toBe('room');
      for (const d of z.doors) expect(Math.hypot(d.cx + 0.5 - e.x, d.cz + 0.5 - e.z)).toBeGreaterThanOrEqual(2);
      expect(Math.hypot(e.x - g.map.spawn.x, e.z - g.map.spawn.z) >= 8 || e.y > 1).toBe(true);
      expect(e.state).toBe('asleep'); expect(e.hp).toBe(e.kind === 'lamina' ? LAMINA_HP : TWISTED_HP);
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

describe('Lâmina Mortal', () => {
  const lam = (g: Game, level = -1) => g.twisted.list.find((e) => e.kind === 'lamina' && (level < 0 || Math.round(e.y / H) === level))!;
  const away = (g: Game) => { g.player.x = g.map.spawn.x; g.player.z = g.map.spawn.z; g.player.y = 0; };
  it('entre os 8, uma por andar; o dobro da vida do Retorcido', () => {
    const l = mk().twisted.list;
    expect(l.length).toBe(8);
    for (const lv of [0, 1]) expect(l.filter((e) => e.kind === 'lamina' && Math.round(e.y / H) === lv).length).toBe(1);
    for (const e of l) expect(e.hp).toBe(e.kind === 'lamina' ? LAMINA_HP : TWISTED_HP);
    expect(LAMINA_HP).toBe(TWISTED_HP * 2);
  });
  it('o bote tira 2 barras', () => {
    const g = mk(), e = lam(g); near(g, e, 5); e.state = 'chase';
    step(g, 4, {});
    expect(g.player.hp).toBe(2);
  });
  it('a ceifada tira 2 barras', () => {
    const g = mk(), e = lam(g); near(g, e, 1.2); e.state = 'chase'; e.yaw = Math.atan2(g.player.x - e.x, g.player.z - e.z);
    step(g, 0.6, {});
    expect(g.events.some((v) => v.type === 'twistedSlash')).toBe(true); expect(g.player.hp).toBe(2);
  });
  it('acima da metade da vida, luta como o Retorcido: recua e desvia', () => {
    const g = mk(), e = lam(g); near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 24); expect(e.state).toBe('recoil');
  });
  it('com metade da vida ou menos, sai correndo para longe do jogador', () => {
    const g = mk(), e = lam(g); near(g, e, 3, true); e.state = 'chase';
    g.twisted.hurt(e, 24); g.twisted.hurt(e, 24);
    expect(e.hp).toBe(LAMINA_HP - 48); expect(e.state).toBe('flee'); expect(g.events.some((v) => v.type === 'twistedFlee')).toBe(true);
    const d0 = dist(g, e); step(g, 2, {});
    expect(e.state).toBe('flee'); expect(dist(g, e)).toBeGreaterThan(d0 + 4);
    expect(g.player.hp).toBe(4);
  });
  it('fugindo, outro tiro não a faz parar', () => {
    const g = mk(), e = lam(g); near(g, e, 3, true); e.state = 'chase';
    g.twisted.hurt(e, 48); step(g, 0.5, {}); g.twisted.hurt(e, 8);
    expect(e.state).toBe('flee'); const d0 = dist(g, e); step(g, 1, {}); expect(dist(g, e)).toBeGreaterThan(d0 + 1.5);
  });
  it('depois de um tempo longe do jogador, deita no chão e regenera até a vida cheia; então se levanta', () => {
    const g = mk(), e = lam(g, 1); near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 50); away(g);
    step(g, FLEE_REST - 0.5, {}); expect(e.state).toBe('flee');
    step(g, 1, {}); expect(e.state).toBe('rest'); expect(g.events.some((v) => v.type === 'twistedRest')).toBe(true);
    const h0 = e.hp, x = e.x, z = e.z; step(g, 2, {});
    expect(e.hp).toBeGreaterThan(h0 + 5); expect(e.hp).toBeLessThan(LAMINA_HP); expect(e.x).toBe(x); expect(e.z).toBe(z);
    step(g, (LAMINA_HP - 30) / REGEN, {});
    expect(e.hp).toBe(LAMINA_HP); expect(e.state).not.toBe('rest'); expect(e.state).not.toBe('flee');
  });
  it('descansando, levanta se o jogador chega perto', () => {
    const g = mk(), e = lam(g); e.state = 'rest'; e.hp = 50; near(g, e, 2.5);
    step(g, 0.1, {}); expect(e.state).toBe('waking');
    step(g, 1.2, {}); expect(['chase', 'windup', 'lunge', 'ceifar']).toContain(e.state);
  });
  it('levou tiro descansando, ainda fraca: foge de novo', () => {
    const g = mk(), e = lam(g); e.state = 'rest'; e.hp = 38; near(g, e, 6);
    g.twisted.hurt(e, 8); expect(e.state).toBe('flee');
  });
  it('sem vida, cai como o Retorcido e levanta 2 min depois com a vida cheia', () => {
    const g = mk(), e = lam(g); near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 50); expect(e.state).toBe('flee'); g.twisted.hurt(e, 30); expect(e.state).toBe('down');
    away(g); step(g, KO_TIME + 1); expect(e.state).not.toBe('down'); expect(e.hp).toBe(LAMINA_HP);
  });
  it('perseguida de perto sem trégua, ela se vira e luta em vez de fugir para sempre', () => {
    const g = mk(), e = lam(g); near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 50); expect(e.state).toBe('flee');
    for (let t = 0; t < CORNER_TIME + 0.3 && (e.state as string) === 'flee'; t += 0.05) { near(g, e, 2); step(g, 0.05, {}); }
    expect(e.state).toBe('chase');
  });
  it('ferida e sem achar o jogador, desiste e descansa ali mesmo em vez de voltar para dormir sem se curar', () => {
    const g = mk(), e = lam(g, 1); e.state = 'chase'; e.hp = 30; away(g);
    step(g, GIVE_UP + 0.5, {}); expect(e.state).toBe('rest');
    step(g, 3, {}); expect(e.hp).toBeGreaterThan(40);
  });
  it('o Retorcido comum nunca foge', () => {
    const g = mk(), e = g.twisted.list.find((o) => o.kind === 'retorcido')!; near(g, e, 3); e.state = 'chase';
    g.twisted.hurt(e, 30); expect(e.state).toBe('recoil');
  });
  it('na rede: os estados novos vão no fim da lista e o tipo viaja junto', () => {
    expect(TSTATES.slice(-2)).toEqual(['flee', 'rest']); expect(TSTATES.indexOf('ceifar')).toBe(11);
    const l = twistedList({ twisted: [1, 0, 2, 0.5, TSTATES.indexOf('rest'), 0.2, 1, 3, 0, 4, 0, 0, 0, 0] });
    expect(l.map((e) => e.kind)).toEqual(['lamina', 'retorcido']); expect(l[0].state).toBe('rest');
  });
});

describe('Retorcido: ouve-se ele chegando', () => {
  it('perseguindo, grita a cada poucos segundos, e o grito diz de que tipo ele é', () => {
    const g = mk(), e = g.twisted.list[0];
    near(g, e, 6); e.state = 'chase'; e.t = 0;
    const gritos: { t: number; kind?: string }[] = [];
    for (let t = 0; t < 12; t += 0.05) {
      g.events.length = 0; near(g, e, 6); g.player.hp = 99; g.update(0.05, { ...noInput(), yaw: g.player.yaw });
      for (const ev of g.events) if (ev.type === 'twistedCry' && ev.id === e.id) gritos.push({ t, kind: ev.kind });
      if (e.state !== 'chase') { e.state = 'chase'; e.t = 0; }
    }
    expect(gritos.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < gritos.length; k++) { const gap = gritos[k].t - gritos[k - 1].t; expect(gap).toBeGreaterThan(1.9); expect(gap).toBeLessThan(4.6); }
    expect(gritos[0].kind).toBe(e.kind);
  });
  it('dormindo, não grita; e todo som dele leva o tipo (o comum e a Lâmina soam diferentes)', () => {
    const g = mk();
    for (const o of g.twisted.list) o.state = 'asleep';
    g.player.x = g.map.spawn.x; g.player.z = g.map.spawn.z; g.events.length = 0;
    step(g, 10);
    expect(g.events.filter((ev) => ev.type === 'twistedCry').length).toBe(0);
    const e = g.twisted.list.find((o) => o.kind === 'lamina')!; near(g, e, 2.5); g.events.length = 0; step(g, 1.5);
    const w = g.events.find((ev) => ev.type === 'twistedWake'); expect(w?.kind).toBe('lamina');
  });
});
