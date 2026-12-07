import { describe, it, expect } from 'vitest';
import { Game, noInput, Input, RADIUS } from './game';
import { H, surface, idx, B_PALLET, type StraightRamp } from './map';
import { ESCOLA_VELHA } from './escolaVelha';

/** the old school: these tests stand on its doors, glass and stairs */
const quiet = (seed = 1) => { const g = new Game(seed, { skillChecks: false, layout: ESCOLA_VELHA }); g.monster.update = () => {}; g.monster.hear = () => {}; return g; };
const run = (g: Game, secs: number, inp: Partial<Input>) => { const i = { ...noInput(), ...inp }; for (let t = 0; t < secs - 1e-9; t += 0.05) { g.update(0.05, { ...i, yaw: inp.yaw ?? g.player.yaw }); i.interactPressed = false; i.skillPressed = false; } };
const face = (g: Game, x: number, z: number) => { g.player.yaw = Math.atan2(-(x - g.player.x), -(z - g.player.z)); };
const standNear = (g: Game, cx: number, cz: number, level: number) => {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (surface(g.map, cx + 0.5 + dx, cz + 0.5 + dz, level * H) !== null) {
    g.player.x = cx + 0.5 + dx * 0.95; g.player.z = cz + 0.5 + dz * 0.95; g.player.y = level * H; face(g, cx + 0.5, cz + 0.5); return;
  }
  throw new Error('sem vizinho livre');
};

describe('jogador', () => {
  it('golpe do Carniceiro: 4 barras → 2 vivo; com 2 barras → morte', () => {
    const g = quiet();
    g.damagePlayer(2); expect(g.player.hp).toBe(2); expect(g.status).toBe('playing');
    g.player.invuln = 0; g.damagePlayer(2); expect(g.status).toBe('dead'); expect(g.events.some((e) => e.type === 'death')).toBe(true);
  });
  it('o golpe e a morte dizem de onde veio o ataque (a câmera é jogada para o lado)', () => {
    const g = quiet();
    g.damagePlayer(2, { x: 5, z: -3 }); expect(g.events.find((e) => e.type === 'hit')).toMatchObject({ x: 5, z: -3 });
    g.player.invuln = 0; g.damagePlayer(2, { x: 1, z: 2 }); expect(g.events.find((e) => e.type === 'death')).toMatchObject({ x: 1, z: 2 });
  });
  it('com 1 barra o golpe também mata', () => { const g = quiet(); g.player.hp = 1; g.damagePlayer(2); expect(g.status).toBe('dead'); });
  it('cura: 4 s por barra, 1 carga por barra (2→4 em 8 s)', () => {
    const g = quiet(); g.player.hp = 2; g.player.medkit = 4;
    run(g, 3.9, { heal: true }); expect(g.player.hp).toBe(2);
    run(g, 0.2, { heal: true }); expect(g.player.hp).toBe(3); expect(g.player.medkit).toBe(3);
    run(g, 4.0, { heal: true }); expect(g.player.hp).toBe(4); expect(g.player.medkit).toBe(2);
    run(g, 5, { heal: true }); expect(g.player.hp).toBe(4); expect(g.player.medkit).toBe(2);
  });
  it('cura de 0 a cheio levaria 16 s: 1→4 usa 3 cargas em 12 s', () => {
    const g = quiet(); g.player.hp = 1; g.player.medkit = 4;
    run(g, 11.9, { heal: true }); expect(g.player.hp).toBe(3);
    run(g, 0.3, { heal: true }); expect(g.player.hp).toBe(4); expect(g.player.medkit).toBe(1);
  });
  it('andar cancela a cura', () => {
    const g = quiet(); g.player.hp = 2; g.player.medkit = 4;
    run(g, 3, { heal: true }); run(g, 0.2, { heal: true, mz: 1 }); run(g, 3, { heal: true }); expect(g.player.hp).toBe(2);
  });
  it('busca leva 2,5 s e entrega o item', () => {
    const g = quiet(); const c = g.map.containers.find((q) => q.loot === 'lock')!;
    standNear(g, c.cx, c.cz, c.level);
    run(g, 2.4, { interact: true }); expect(c.searched).toBe(false);
    run(g, 0.2, { interact: true }); expect(c.searched).toBe(true); expect(g.player.locks).toBe(1);
  });
  it('achar chave avisa o Carniceiro', () => {
    const g = quiet(); let called = 0; g.monster.onKeyPicked = () => { called++; };
    const c = g.map.containers.find((q) => q.loot === 'key')!;
    standNear(g, c.cx, c.cz, c.level); run(g, 2.6, { interact: true });
    expect(g.player.keys).toBe(1); expect(called).toBe(1);
  });
  it('tranca: gasta 1 item, e o armário só pode ser trancado uma vez', () => {
    const g = quiet(); const l = g.map.lockers[0]; g.player.locks = 2; g.twisted.list = [];   // a Retorcido sleeps within reach of this locker: his reap would interrupt the lock
    g.player.x = l.cx + 0.5 + l.dx; g.player.z = l.cz + 0.5 + l.dz; g.player.y = l.level * H; face(g, l.cx + 0.5, l.cz + 0.5);
    run(g, 1.6, { interact: true }); expect(l.locked).toBe(true); expect(g.player.locks).toBe(1);
    l.locked = false; run(g, 3, { interact: true }); expect(l.locked).toBe(false); expect(g.player.locks).toBe(1);
    expect(g.prompt).toBe('Tranca destruída');
  });
  it('saída: recusa com menos de 3 chaves, abre com 3 depois de 3 s', () => {
    const g = quiet(); g.player.x = g.map.exit.x; g.player.z = g.map.exit.z - 0.5; g.player.yaw = Math.PI;
    g.player.keys = 2; run(g, 5, { interact: true }); expect(g.status).toBe('playing');
    g.player.keys = 3; run(g, 2.9, { interact: true }); expect(g.status).toBe('playing');
    run(g, 0.2, { interact: true }); expect(g.status).toBe('escaped');
  });
  it('skill check falhado faz barulho de 40 m e atrasa a ação', () => {
    const g = quiet(); const heard: number[] = []; g.monster.hear = (n) => { heard.push(n.radius); };
    g.player.hp = 2; g.player.medkit = 4; run(g, 2, { heal: true });
    const before = g.player.action!.progress;
    g.skill = { phase: 'run', t: 0, angle: 0, zone: 0.5, len: 0.13 }; g.resolveSkill(false);
    expect(heard).toContain(40); expect(g.player.action!.progress).toBeLessThan(before);
  });
  it('skill check: acertar na zona passa, deixar passar falha', () => {
    const g = quiet(); g.player.hp = 2; g.player.medkit = 4; run(g, 1, { heal: true });
    g.skill = { phase: 'run', t: 0.55, angle: 0, zone: 0.5, len: 0.13 };
    g.update(0.05, { ...noInput(), heal: true, skillPressed: true });
    expect(g.events.some((e) => e.type === 'skillGood')).toBe(true);
    g.skill = { phase: 'run', t: 1.09, angle: 0, zone: 0.5, len: 0.13 };
    g.update(0.05, { ...noInput(), heal: true });
    expect(g.events.some((e) => e.type === 'skillFail')).toBe(true);
  });
  it('vidro: andar faz barulho de 28 m, agachado não', () => {
    const g = quiet(); const heard: number[] = []; g.monster.hear = (n) => { heard.push(n.radius); };
    g.player.x = 12.5; g.player.z = 19.5; g.player.yaw = 0; // vidro no corredor da escada noroeste
    run(g, 2, { mz: 1, sneak: true }); expect(heard).not.toContain(28);
    g.player.z = 19.5; run(g, 1.5, { mz: 1 }); expect(heard).toContain(28);
  });
  it('barricada: derrubar bloqueia o corredor, pular atravessa, parede segura o jogador', () => {
    const g = quiet(); const pl = g.map.pallets.find((q) => q.level === 0 && q.alongX)!; const [cx, cz] = pl.cells[0];
    g.player.x = cx + 0.5; g.player.z = cz - 0.6; face(g, cx + 0.5, cz + 0.5);
    g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true });
    expect(pl.state).toBe('down'); expect(g.map.block[0][idx(cx, cz)]).toBe(B_PALLET);
    run(g, 2, { mz: 1, run: true }); expect(g.player.z).toBeLessThan(cz);
    g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true });
    run(g, 1, {}); expect(g.player.z).toBeGreaterThan(cz + 1);
  });
  it('derrubar barricada com o jogador em cima empurra para um lado livre', () => {
    for (const pl of quiet().map.pallets) {
      const g = quiet(); const p = g.map.pallets[pl.id], [cx, cz] = p.cells[1];
      g.player.x = cx + 0.5; g.player.z = cz + 0.5; g.player.y = p.level * H; g.player.yaw = 0;
      g.update(0.05, { ...noInput(), yaw: 0, interact: true, interactPressed: true });
      if (p.state !== 'down') { (g as unknown as { dropPallet(q: typeof p): void }).dropPallet(p); }
      expect(surface(g.map, g.player.x, g.player.z, g.player.y), `barricada ${p.id}`).not.toBeNull();
      expect(g.map.block[p.level][idx(Math.floor(g.player.x), Math.floor(g.player.z))], `barricada ${p.id}`).not.toBe(B_PALLET);
    }
  });
  it('barricada cai na beirada do corpo (centro 0,1 m fora): o jogador não fica preso', () => {
    for (const pl of quiet().map.pallets) for (const side of [-1, 1]) {
      const g = quiet(); const p = g.map.pallets[pl.id], [cx, cz] = p.cells[0], y = p.level * H;
      // centro do jogador 0,1 m fora da célula, do lado `side`
      if (p.alongX) { g.player.x = cx + 0.5; g.player.z = side < 0 ? cz - 0.1 : cz + 1.1; }
      else { g.player.z = cz + 0.5; g.player.x = side < 0 ? cx - 0.1 : cx + 1.1; }
      g.player.y = y; (g as unknown as { dropPallet(q: typeof p): void }).dropPallet(p);
      const pp = g.player, tag = `barricada ${p.id} lado ${side}`;
      for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) expect(surface(g.map, pp.x + ax * RADIUS, pp.z + az * RADIUS, pp.y), tag).not.toBeNull();
      const x0 = pp.x, z0 = pp.z;
      // anda para longe da barricada por 1 s
      const away = p.alongX ? (side < 0 ? 0 : Math.PI) : (side < 0 ? Math.PI / 2 : -Math.PI / 2);
      run(g, 1, { mz: 1, yaw: away });
      expect(Math.hypot(pp.x - x0, pp.z - z0), tag).toBeGreaterThan(0.5);
    }
  });
  describe('deslize nas quinas', () => {
    // porta de 2 m da Sala 2 na parede z = 15, vão em x = 44..46 (batente direito em x = 46)
    const door = (g: Game) => { const z = g.map.zones.find((q) => q.name === 'Sala 2')!; const xs = z.doors.filter((d) => d.cx >= 44 && d.cx <= 45).map((d) => d.cx); expect(xs.sort()).toEqual([44, 45]); return { jamb: 46, wallZ: 15 }; };
    const ok = (g: Game) => { const p = g.player; for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { expect(surface(g.map, p.x + ax * 0.3, p.z + az * 0.3, p.y)).not.toBeNull(); } expect(g.map.block[0][idx(Math.floor(p.x), Math.floor(p.z))]).not.toBe(B_PALLET); };
    const walk = (g: Game, secs: number, inp: Partial<Input>) => { for (let t = 0; t < secs - 1e-9; t += 0.05) { run(g, 0.05, inp); ok(g); } };
    it('raspão de 0,2 m na quina: atravessa a porta', () => {
      const g = quiet(), d = door(g); g.player.x = d.jamb - 0.3 + 0.2; g.player.z = d.wallZ + 2; g.player.yaw = 0;
      walk(g, 2, { mz: 1, yaw: 0 }); expect(g.player.z).toBeLessThan(d.wallZ - 1);
    });
    it('sobreposição de 0,4 m: não atravessa', () => {
      const g = quiet(), d = door(g); g.player.x = d.jamb - 0.3 + 0.4; g.player.z = d.wallZ + 2; g.player.yaw = 0;
      walk(g, 2, { mz: 1, yaw: 0 }); expect(g.player.z).toBeGreaterThan(d.wallZ + 1);
    });
    it('de frente para a parede: não escorrega', () => {
      const g = quiet(), d = door(g); g.player.x = 40.5; g.player.z = d.wallZ + 2; g.player.yaw = 0;
      walk(g, 1, { mz: 1, yaw: 0 }); expect(Math.abs(g.player.x - 40.5)).toBeLessThan(0.01);
    });
    it('nunca entra na barricada derrubada ao raspar nela', () => {
      const g = quiet(); const pl = g.map.pallets.find((q) => q.level === 0 && q.alongX)!; const [cx, cz] = pl.cells[0];
      g.player.x = cx + 0.5; g.player.z = cz - 0.6; face(g, cx + 0.5, cz + 0.5);
      g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true }); expect(pl.state).toBe('down');
      for (const x of [cx + 0.35, cx + 1.65]) { g.player.x = x; g.player.z = cz - 0.6; walk(g, 2, { mz: 1, yaw: Math.PI }); expect(g.player.z).toBeLessThan(cz - 0.29); }
    });
  });
  it('janela: pular leva ao outro lado', () => {
    const g = quiet(); const w = g.map.windows.find((q) => q.level === 0 && q.passX)!;
    g.player.x = w.cx - 0.6; g.player.z = w.cz + 0.5; face(g, w.cx + 0.5, w.cz + 0.5);
    g.update(0.05, { ...noInput(), yaw: g.player.yaw, interact: true, interactPressed: true });
    run(g, 1, {}); expect(g.player.x).toBeGreaterThan(w.cx + 1);
  });
  it('nunca atravessa parede nem sobe degrau impossível', () => {
    const g = quiet();
    for (let k = 0; k < 40; k++) { const yaw = k * 1.3; run(g, 3, { mz: 1, run: true, yaw }); expect(surface(g.map, g.player.x, g.player.z, g.player.y)).not.toBeNull(); }
  });
  it('sobe a escada sudeste andando', () => {
    const g = quiet(); const r = g.map.ramps[1] as StraightRamp; g.player.x = r.x0 - 0.5; g.player.z = r.z0 + 0.5; g.player.y = 0;
    run(g, 4, { mz: 1, run: true, yaw: -Math.PI / 2 });
    expect(r.rise).toBe(1);
    expect(g.player.y).toBeGreaterThan(H - 0.4);
  });
  it('morto ou em fuga: comandos são ignorados', () => {
    const g = quiet(); g.player.hp = 2; g.damagePlayer(2); const x = g.player.x, z = g.player.z;
    run(g, 1, { mz: 1, interact: true, heal: true }); expect(g.player.x).toBe(x); expect(g.player.z).toBe(z);
  });
});

describe('objetivo', () => {
  it('ao achar a última chave, manda ir para a saída', () => {
    const g = new Game(1), c = g.map.containers[0];
    g.player.keys = 2; c.loot = 'key';
    (g as unknown as { finishSearch(c: unknown): void }).finishSearch(c);
    expect(g.player.keys).toBe(3);
    expect(g.message?.text).toMatch(/saída/i);
  });
});
