import { describe, it, expect } from 'vitest';
import { Game, noInput, type Input } from './game';
import { Match, SIM_DT } from './match';
import { idx, levelOf } from './map';
import { canStand, VAULT_FAST, VAULT_TIME } from './body';
import { BARRELS, START_SHELLS, MEDKIT_CHARGES } from './rules';
import { ESCOLA_VELHA } from './escolaVelha';
import { SON_KINDS, sonPadrao, DENIS_SALTO, EMY_RECARGA, DOUGLAS_EXTRA, DOUGLAS_BUSCA, type SonKind } from './sonhadores';

describe('os sonhadores', () => {
  it('quatro, e cada lugar da sala começa com um diferente', () => {
    expect(SON_KINDS).toEqual(['denis', 'bianca', 'emy', 'douglas']);
    expect(new Set([0, 1, 2, 3].map(sonPadrao)).size).toBe(4);
    expect(DENIS_SALTO).toBeLessThan(1); expect(EMY_RECARGA).toBe(20); expect(DOUGLAS_EXTRA).toBe(6); expect(DOUGLAS_BUSCA).toBe(3);
  });
});

// ---- the game alone ----
type Priv = { vaultWindow(w: unknown, fast: boolean): void; finishSearch(c: unknown): void };
const solo = (quem?: SonKind) => {
  const g = new Game(1, { skillChecks: false, hands: false, twisted: false, layout: ESCOLA_VELHA, ...(quem ? { sonhador: quem } : {}) });
  g.monster.update = () => {};
  const heard: string[] = []; g.noise = (_x, _z, _y, _r, kind) => { heard.push(kind); };
  return { g, heard, priv: g as unknown as Priv };
};
const step = (g: Game, secs: number, i: Partial<Input> = {}) => { for (let t = 0; t < secs - 1e-9; t += 0.05) g.update(0.05, { ...noInput(), yaw: g.player.yaw, ...i }); };
/** a glass cell with clear floor two cells on, along +z, on the ground floor */
const glassRun = (map: Game['map']) => {
  for (let k = 0; k < map.glass[0].length; k++) if (map.glass[0][k] && !map.ramp[k]) {
    const cx = k % 64, cz = Math.floor(k / 64);
    const b = { x: cx + 0.5, y: 0, z: cz - 0.6, yaw: 0, vault: null, moving: false, running: false, sneaking: false };
    if (canStand(map, b, cx + 0.5, cz - 0.6) && canStand(map, b, cx + 0.5, cz + 0.5)) return { x: cx + 0.5, z: cz - 0.6, cell: k };
  }
  throw new Error('sem vidro');
};

describe('sonhadores no jogo solo', () => {
  it('padrão: Denis', () => { expect(solo().g.sonhador).toBe('denis'); });
  it('Bianca começa com um kit médico; os outros sem', () => {
    expect(solo('bianca').g.player.medkit).toBe(MEDKIT_CHARGES);
    expect(solo('denis').g.player.medkit).toBe(0);
  });
  it('Douglas começa com 6 cartuchos a mais e cada busca lhe dá de 1 a 3', () => {
    const { g, priv } = solo('douglas');
    expect(g.gun.loaded + g.gun.reserve).toBe(START_SHELLS + DOUGLAS_EXTRA);
    const got = g.map.containers.slice(0, 30).map((c) => { const r = g.gun.reserve; priv.finishSearch(c); return g.gun.reserve - r; });
    expect(Math.min(...got)).toBe(1); expect(Math.max(...got)).toBe(3);
    const n = solo('bianca'); const r = n.g.gun.reserve; n.priv.finishSearch(n.g.map.containers[0]); expect(n.g.gun.reserve - r).toBe(1);
    expect(n.g.gun.loaded + r).toBe(START_SHELLS);
  });
  it('Denis salta mais depressa', () => {
    const w = (q: SonKind, fast: boolean) => { const { g, priv } = solo(q), win = g.map.windows.find((x) => x.level === 0)!; g.player.x = win.passX ? win.cx - 0.5 : win.cx + 0.5; g.player.z = win.passX ? win.cz + 0.5 : win.cz - 0.5; priv.vaultWindow(win, fast); return g.player.vault!.dur; };
    expect(w('denis', true)).toBeCloseTo(VAULT_FAST * DENIS_SALTO); expect(w('denis', false)).toBeCloseTo(VAULT_TIME * DENIS_SALTO);
    expect(w('emy', true)).toBeCloseTo(VAULT_FAST);
  });
  it('Emy: salto rápido e vidro em silêncio, depois 20 s até o silêncio voltar', () => {
    const { g, heard, priv } = solo('emy'), win = g.map.windows.find((x) => x.level === 0)!;
    const vault = () => { g.player.vault = null; g.player.x = win.passX ? win.cx - 0.5 : win.cx + 0.5; g.player.z = win.passX ? win.cz + 0.5 : win.cz - 0.5; g.player.y = 0; priv.vaultWindow(win, true); };
    vault(); expect(heard).not.toContain('vault'); expect(g.emyRecarga).toBeCloseTo(EMY_RECARGA);
    vault(); expect(heard).toContain('vault');             // spent: the next is heard
    step(g, EMY_RECARGA + 0.1); expect(g.emyRecarga).toBe(0);
    const at = glassRun(g.map); g.player.vault = null; g.player.x = at.x; g.player.z = at.z; g.player.y = 0; g.player.yaw = Math.PI;
    heard.length = 0; step(g, 0.5, { mz: 1 });
    expect(levelOf(g.player.y)).toBe(0); expect(heard).not.toContain('glass'); expect(g.emyRecarga).toBeGreaterThan(EMY_RECARGA - 1);
  });
  it('sem a Emy o vidro e o salto rápido são ouvidos', () => {
    const { g, heard, priv } = solo('denis'), win = g.map.windows.find((x) => x.level === 0)!;
    g.player.x = win.passX ? win.cx - 0.5 : win.cx + 0.5; g.player.z = win.passX ? win.cz + 0.5 : win.cz - 0.5; priv.vaultWindow(win, true);
    expect(heard).toContain('vault');
    const at = glassRun(g.map); g.player.vault = null; g.player.x = at.x; g.player.z = at.z; g.player.yaw = Math.PI;
    step(g, 0.5, { mz: 1 }); expect(heard).toContain('glass');
  });
});

// ---- the match ----
const mk = (sons: (SonKind | undefined)[]) => new Match(7, [...sons.map((s, k) => ({ id: `s${k}`, side: 'sonhador' as const, ...(s ? { son: s } : {}) })), { id: 'n', side: 'pesadelo' as const }], { skillChecks: false, enemies: false });
const drive = (mt: Match, id: string, i: Partial<Input>, steps: number) => {
  for (let k = 0; k < steps; k++) { const p = mt.players.get(id)!; mt.push(id, p.qseq + 1, [{ ...noInput(), yaw: p.body.yaw, ...i }]); mt.step(); }
};
const atWindow = (mt: Match, id: string) => {
  const w = mt.map.windows.find((x) => x.level === 0)!, b = mt.players.get(id)!.body;
  b.x = w.passX ? w.cx - 0.5 : w.cx + 0.5; b.z = w.passX ? w.cz + 0.5 : w.cz - 0.5; b.y = 0; b.vault = null; b.yaw = w.passX ? -Math.PI / 2 : Math.PI;
  return b;
};

describe('sonhadores na partida', () => {
  it('sem escolha, cada um pelo lugar; a escolha vale', () => {
    const mt = mk([undefined, undefined, 'douglas']);
    expect(['s0', 's1', 's2'].map((id) => mt.players.get(id)!.son!.quem)).toEqual(['denis', 'bianca', 'douglas']);
    expect(mt.snap().players.find((p) => p.id === 's2')!.son!.quem).toBe('douglas');
  });
  it('Bianca com kit; Douglas com +6', () => {
    const mt = mk(['bianca', 'douglas', 'emy']), s = (id: string) => mt.players.get(id)!.son!;
    expect(s('s0').inv.medkit).toBe(MEDKIT_CHARGES); expect(s('s2').inv.medkit).toBe(0);
    expect(s('s1').inv.gun.loaded + s('s1').inv.gun.reserve).toBe(START_SHELLS + DOUGLAS_EXTRA);
    expect(s('s0').inv.gun.loaded + s('s0').inv.gun.reserve).toBe(START_SHELLS);
    expect(s('s0').inv.gun.loaded).toBe(BARRELS);
  });
  it('Denis salta mais depressa (e a previsão do convidado sabe disso)', () => {
    const mt = mk(['denis', 'bianca']);
    const a = atWindow(mt, 's0'); drive(mt, 's0', { run: true, interactPressed: true }, 1);
    expect(a.vault!.dur).toBeCloseTo(VAULT_FAST * DENIS_SALTO);
    const b = atWindow(mt, 's1'); drive(mt, 's1', { interactPressed: true }, 1);
    expect(b.vault!.dur).toBeCloseTo(VAULT_TIME);
    expect(mt.snap().players.find((p) => p.id === 's0')!.vaultMul).toBeCloseTo(DENIS_SALTO);
  });
  it('Emy: o salto rápido não dá alerta nem é ouvido; o seguinte, sim; o silêncio volta em 20 s', () => {
    const mt = mk(['emy']);
    atWindow(mt, 's0'); mt.drainEvents(); drive(mt, 's0', { run: true, interactPressed: true }, 1);
    expect(mt.alerts).toHaveLength(0);
    expect(mt.drainEvents().find((e) => e.type === 'vault')?.kind).toBe('silencio');
    expect(mt.players.get('s0')!.son!.quiet).toBeGreaterThan(EMY_RECARGA - 0.1);
    drive(mt, 's0', {}, Math.ceil(1 / SIM_DT));
    atWindow(mt, 's0'); drive(mt, 's0', { run: true, interactPressed: true }, 1);
    expect(mt.alerts).toHaveLength(1);
    drive(mt, 's0', {}, Math.ceil((EMY_RECARGA) / SIM_DT));
    expect(mt.players.get('s0')!.son!.quiet).toBe(0);
  });
  it('Emy pisa no vidro em silêncio; os outros não', () => {
    for (const [q, loud] of [['emy', false], ['denis', true]] as const) {
      const mt = mk([q]), at = glassRun(mt.map), b = mt.players.get('s0')!.body;
      b.x = at.x; b.z = at.z; b.y = 0; b.yaw = Math.PI; mt.drainEvents();
      drive(mt, 's0', { mz: 1 }, Math.ceil(0.5 / SIM_DT));
      expect(mt.drainEvents().some((e) => e.type === 'glass')).toBe(loud);
      expect(mt.alerts.length > 0).toBe(loud);
      expect(idx(Math.floor(b.x), Math.floor(b.z))).not.toBe(-1);
    }
  });
  it('Douglas acha de 1 a 3 cartuchos por busca', () => {
    const mt = mk(['douglas', 'bianca']), s0 = mt.players.get('s0')!.son!;
    const got = mt.map.containers.slice(0, 30).map((c) => { const r = s0.inv.gun.reserve; mt.searched('s0', c.id); return s0.inv.gun.reserve - r; });
    expect(Math.min(...got)).toBe(1); expect(Math.max(...got)).toBe(3);
  });
});
