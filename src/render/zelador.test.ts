import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import raw from '../assets/modelos/zelador.bbmodel?raw';
import { parseBB } from './bbmodel';
import { ZeladorView, ZEL_OSSOS, zelAnim, zelAnimAI, BURST_SHOW, type ZAnim, type ZeladorLike } from './zelador';
import { BURST_GAP } from '../sim/zelador';

const mk = (anim: ZAnim): ZeladorLike => ({ x: 3, y: 0, z: 4, yaw: 0, anim });
const settle = (anim: ZAnim, secs = 1.5, speed = 0) => { const m = mk(anim), v = new ZeladorView(); for (let k = 0; k < secs * 60; k++) { m.z += speed / 60; v.update(1 / 60, m); } v.group.updateMatrixWorld(true); return { m, v }; };
const tip = (v: ZeladorView, m: ZeladorLike) => v.bonePos('espada_ponta', new THREE.Vector3()).sub(new THREE.Vector3(m.x, m.y, m.z));
const power = { mode: 'livre' as const, locker: -1, t: 0, cooldown: 0, stealth: 0 };
const pes = (o: object = {}) => ({ kind: 'zelador' as const, attack: 'pronto' as const, stun: 0, breaking: false, power, wire: { down: false, charges: 2, gap: 0, recharge: 0 }, ...o });

describe('O Zelador: modelo', () => {
  const model = parseBB(JSON.parse(raw));
  it('o arquivo tem todos os ossos que o jogo procura, e só a espada vem girada', () => {
    const names = model.bones.map((b) => b.name);
    for (const n of ZEL_OSSOS) expect(names, n).toContain(n);
    for (const b of model.bones) if (!b.name.startsWith('espada')) expect(b.rotation, b.name).toEqual([0, 0, 0]);
    expect(model.textures[0].source.startsWith('data:image/png;base64,')).toBe(true);
  });
  it('ele é alto (mais de 2,1 m) e fica com os pés no chão', () => {
    const { v } = settle('parado'), box = new THREE.Box3().setFromObject(v.group, true);
    expect(box.max.y).toBeGreaterThan(2.1); expect(box.max.y).toBeLessThan(2.4); expect(box.min.y).toBeGreaterThan(-0.06); expect(box.min.y).toBeLessThan(0.06);
  });
});

describe('O Zelador: a espada', () => {
  it('parado ou andando, a ponta arrasta no chão atrás dele', () => {
    for (const [anim, speed] of [['parado', 0], ['andando', 5.7], ['arrastando', 4.9]] as const) {
      const m = mk(anim), v = new ZeladorView();
      for (let k = 0; k < 180; k++) { m.z += speed / 60; v.update(1 / 60, m); if (k > 60) { const p = tip(v, m); expect(p.y, `${anim} q${k}`).toBeGreaterThan(-0.06); expect(p.y, `${anim} q${k}`).toBeLessThan(0.12); expect(p.z, `${anim} q${k}`).toBeLessThan(-0.8); } }
    }
  });
  it('preparando o golpe, a espada sobe acima da cabeça; no golpe, desce à frente', () => {
    const up = settle('preparando'); expect(tip(up.v, up.m).y).toBeGreaterThan(2.2);
    const m = mk('preparando'), v = new ZeladorView(); for (let k = 0; k < 60; k++) v.update(1 / 60, m);
    m.anim = 'golpe'; let low = Infinity, ahead = -Infinity;
    for (let k = 0; k < 20; k++) { v.update(1 / 60, m); const p = tip(v, m); low = Math.min(low, p.y); ahead = Math.max(ahead, p.z); }
    expect(ahead).toBeGreaterThan(1.2); expect(low).toBeLessThan(1.0); expect(low).toBeGreaterThan(-0.25);
  });
  it('na rajada, ele crava a ponta no chão à frente', () => {
    const { m, v } = settle('rajada', 0.6), p = tip(v, m);
    expect(p.z).toBeGreaterThan(0.2); expect(p.y).toBeLessThan(0.25); expect(p.y).toBeGreaterThan(-0.45);
  });
  it('ao matar, o punho vai ao rosto do sonhador e a lâmina atravessa o peito dele, e o segue quando é erguido', () => {
    const alvo = { rosto: { x: 3, y: 1.6, z: 5.45 }, peito: { x: 3, y: 1.25, z: 5.45 } }, V = () => new THREE.Vector3();
    const run = (anim: ZAnim, secs = 1.5) => { const m: ZeladorLike = { ...mk(anim), alvo }, v = new ZeladorView(); for (let k = 0; k < secs * 60; k++) v.update(1 / 60, m); return v; };
    const soco = run('mataSoco'), om = soco.bonePos('braco_esq', V()), punho = soco.bonePos('mao_esq', V()).sub(om), ir = V().copy(alvo.rosto).sub(om);
    expect(punho.angleTo(ir)).toBeLessThan(0.12);
    expect(soco.bonePos('mao_esq', V()).z).toBeGreaterThan(4.6);
    // the blade's line, hand to point, passes through the chest, with the chest between the two
    const fora = (v: ZeladorView, peito: { x: number; y: number; z: number }) => {
      const a = v.bonePos('espada', V()), b = v.bonePos('espada_ponta', V()).sub(a), len = b.length(), c = V().copy(peito).sub(a), ao = c.dot(b) / len;
      return { dist: c.sub(b.multiplyScalar(ao / len)).length(), ao, len };
    };
    const f = fora(run('mataFinca'), alvo.peito); expect(f.dist).toBeLessThan(0.08); expect(f.ao).toBeGreaterThan(0.2); expect(f.ao).toBeLessThan(f.len);
    // raised: the chest is higher, and the blade is still in it
    const m: ZeladorLike = { ...mk('mataErgue'), alvo: { rosto: { ...alvo.rosto }, peito: { ...alvo.peito } } }, v = new ZeladorView();
    for (let k = 0; k < 120; k++) { m.alvo!.peito.y = 1.25 + 0.7 * Math.min(1, k / 60); v.update(1 / 60, m); }
    const g = fora(v, m.alvo!.peito); expect(g.dist).toBeLessThan(0.08); expect(g.ao).toBeLessThan(g.len);
    // armed, before the thrust: the blade is up, clear of the dreamer
    const arma = run('mataArma'); expect(arma.bonePos('espada_ponta', V()).y).toBeGreaterThan(2.3);
    // and without a target nothing breaks
    const s = settle('mataFinca'); expect(Number.isFinite(tip(s.v, s.m).y)).toBe(true);
  });
  it('some junto com o material ao descartar', () => { const { v } = settle('parado', 0.1); v.dispose(); });
});

describe('O Zelador: qual animação', () => {
  it('segue o estado do pesadelo', () => {
    expect(zelAnim(pes(), false)).toBe('parado'); expect(zelAnim(pes(), true)).toBe('andando');
    expect(zelAnim(pes({ wire: { down: true, charges: 2, gap: 0, recharge: 0 } }), true)).toBe('arrastando');
    expect(zelAnim(pes({ wire: { down: true, charges: 1, gap: BURST_GAP - 0.1, recharge: 0 } }), true)).toBe('rajada');
    expect(zelAnim(pes({ wire: { down: true, charges: 1, gap: BURST_GAP - BURST_SHOW - 0.1, recharge: 0 } }), true)).toBe('arrastando');
    expect(zelAnim(pes({ attack: 'segurando' }), true)).toBe('preparando'); expect(zelAnim(pes({ attack: 'golpe' }), false)).toBe('golpe'); expect(zelAnim(pes({ attack: 'pausa' }), false)).toBe('pausa');
    expect(zelAnim(pes({ stun: 1, attack: 'golpe' }), false)).toBe('atordoado'); expect(zelAnim(pes({ breaking: true }), false)).toBe('quebrando');
    expect(zelAnim(pes({ power: { ...power, mode: 'matando' } }), false)).toBe('matando'); expect(zelAnim(pes({ power: { ...power, mode: 'abrindo' } }), false)).toBe('abrindo');
  });
});

describe('zelAnimAI (offline)', () => {
  const m = (state: string, o: Partial<{ t: number; down: boolean; burstT: number; path: unknown[] }> = {}) => ({ state, t: o.t ?? 0, burstT: o.burstT ?? 0, path: o.path ?? [{}], wire: { down: o.down ?? false, charges: 2, gap: 0, recharge: 0 } }) as unknown as Parameters<typeof zelAnimAI>[0];
  it('each thing he does has its animation', () => {
    expect(zelAnimAI(m('patrol', { down: true }))).toBe('arrastando');
    expect(zelAnimAI(m('chase'))).toBe('andando');
    expect(zelAnimAI(m('wait', { path: [] }))).toBe('parado');
    expect(zelAnimAI(m('windup', { t: 0.1 }))).toBe('preparando');
    expect(zelAnimAI(m('windup', { t: 0.35 }))).toBe('golpe');
    expect(zelAnimAI(m('recover'))).toBe('pausa');
    expect(zelAnimAI(m('recover', { burstT: 0.4 }))).toBe('rajada');
    expect(zelAnimAI(m('stunned'))).toBe('atordoado');
    expect(zelAnimAI(m('breaking'))).toBe('quebrando');
  });
});
