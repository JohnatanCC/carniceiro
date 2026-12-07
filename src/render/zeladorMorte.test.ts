import { describe, it, expect } from 'vitest';
import { ZMORTE_SECS, ZM_SOCO, ZM_FINCA, ZM_ARAMES, ZM_CORTE, zmAnim, zmErgue, zmArames, zmEscuro, zmEventos, zmOlhar } from './zeladorMorte';
import { ZPOSES } from './zelador';
import { CameraRig } from './cameraFx';
import { WireVeil } from './wires';

describe('a morte pelo Zelador', () => {
  it('a ordem: recua o braço, soca, arma a espada, finca, ergue', () => {
    const seq: string[] = [];
    for (let t = 0; t < ZMORTE_SECS; t += 0.02) { const a = zmAnim(t); if (seq[seq.length - 1] !== a) seq.push(a); }
    expect(seq).toEqual(['mataRecua', 'mataSoco', 'mataArma', 'mataFinca', 'mataErgue']);
    for (const a of seq) expect(ZPOSES[a as keyof typeof ZPOSES]).toBeDefined();
    expect(zmAnim(ZM_SOCO)).toBe('mataSoco'); expect(zmAnim(ZM_FINCA)).toBe('mataFinca');
  });
  it('só é erguido depois de fincado, devagar, e fica no alto', () => {
    expect(zmErgue(ZM_FINCA)).toBe(0); expect(zmErgue(ZM_FINCA + 0.2)).toBe(0);
    let last = 0; for (let t = 0; t <= ZMORTE_SECS; t += 0.05) { const v = zmErgue(t); expect(v).toBeGreaterThanOrEqual(last - 1e-9); last = v; }
    expect(zmErgue(ZM_ARAMES)).toBe(1);
  });
  it('os arames vêm depois de erguido, fecham a tela e ela escurece até o corte', () => {
    expect(zmArames(ZM_ARAMES - 0.01)).toBe(0); expect(zmArames(ZM_CORTE)).toBe(1);
    expect(zmArames((ZM_ARAMES + ZM_CORTE) / 2)).toBeGreaterThan(0.2);
    expect(zmEscuro(ZM_ARAMES)).toBe(0); expect(zmEscuro(ZM_CORTE)).toBeGreaterThan(0.6); expect(zmEscuro(ZM_CORTE)).toBeLessThanOrEqual(1);
    for (const t of [NaN, -1, 99]) { expect(Number.isFinite(zmArames(t))).toBe(true); expect(Number.isFinite(zmErgue(t))).toBe(true); expect(Number.isFinite(zmEscuro(t))).toBe(true); }
  });
  it('o olhar fica no rosto dele até a fincada, desce para a lâmina e volta em parte quando é erguido', () => {
    expect(zmOlhar(ZM_SOCO)).toBe(0); expect(zmOlhar(ZM_FINCA + 0.1)).toBeGreaterThan(0.7);
    expect(zmOlhar(ZM_ARAMES)).toBeLessThan(zmOlhar(ZM_FINCA + 0.1)); expect(zmOlhar(ZM_ARAMES)).toBeGreaterThan(0.2);
    expect(Number.isFinite(zmOlhar(NaN))).toBe(true);
  });
  it('cada acontecimento sai uma vez, na ordem, qualquer que seja o passo', () => {
    for (const dt of [1 / 144, 1 / 60, 0.1]) {
      const got: string[] = []; for (let t = 0; t < ZMORTE_SECS; t += dt) got.push(...zmEventos(t, t + dt));
      expect(got.slice(0, 3)).toEqual(['soco', 'finca', 'ergue']);
      expect(got.filter((e) => e === 'arame').length).toBeGreaterThanOrEqual(4); expect(got.filter((e) => e !== 'arame').length).toBe(3);
    }
    expect(zmEventos(1, 1)).toEqual([]);
  });
  it('a câmera: de pé, olhando para ele; fincada, sobe com a espada em vez de cair', () => {
    const run = (lift: number, carniceiro = false) => {
      const c = new CameraRig(); let o = c.update(1 / 60, base);
      for (let k = 0; k < 180; k++) { if (carniceiro) c.kill(3, face); else c.impale(3, face, lift); o = c.update(1 / 60, { ...base, dead: true }); }
      return o;
    };
    const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, moving: false, running: false, sneaking: false, vault: null, held: false, dead: false, hp: 4, maxHp: 4, tension: 0 }, face = { x: 0, y: 2, z: -1.2 };
    const stand = run(0), up = run(1), fell = run(0, true);
    expect(stand.y).toBeGreaterThan(1.4); expect(up.y).toBeGreaterThan(stand.y + 0.5); expect(fell.y).toBeLessThan(0.6);
    expect(up.pitch).toBeLessThan(stand.pitch);   // from up there he is looked down on
  });
  it('o véu de arames cresce das bordas para dentro', () => {
    const v = new WireVeil(new (class { isTexture = true; dispose() {} })() as never);
    v.update(0, 1.6, 72); expect(v.group.visible).toBe(false);
    v.update(0.5, 1.6, 72); const half = v.reach();
    v.update(1, 1.6, 72); expect(v.group.visible).toBe(true); expect(v.reach()).toBeGreaterThan(half); expect(half).toBeGreaterThan(0);
  });
});
