import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TwistedView, POSES, blendPose } from './twisted';
import { breakAngle, ShotgunView } from './shotgun';
import { RELOAD_TIME } from '../sim/game';
import type { Twisted, TState, TKind } from '../sim/twisted';
import raw from '../assets/modelos/retorcido.bbmodel?raw';
import rawLamina from '../assets/modelos/lamina-mortal.bbmodel?raw';
import { ossosFaltando, ossosGirados } from './retorcido/ossos';
import { parseBB, type BBModel } from './bbmodel';

const mk = (state: TState, kind: TKind = 'retorcido'): Twisted => ({ id: 0, kind, x: 3, y: 0, z: 4, yaw: 0.5, hp: 40, state, t: 0, home: { x: 3, y: 0, z: 4 }, homeYaw: 0, path: [], repath: 0, lost: 0, dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0, target: null });

describe('Retorcido: corpo', () => {
  it('dormindo e nocauteado ele fica deitado no chão; em pé ele é alto', () => {
    for (const [state, low] of [['asleep', true], ['down', true], ['chase', false]] as const) {
      const e = mk(state), v = new TwistedView([e]);
      for (let k = 0; k < 120; k++) v.update(1 / 30, { x: 0, y: 0, z: 0 });
      v.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(v.group, true);   // precise: the skinned pose, not the rest pose
      if (low) expect(box.max.y, state).toBeLessThan(0.75); else expect(box.max.y, state).toBeGreaterThan(1.3); // hunched, but tall
      expect(box.min.y, state).toBeGreaterThan(-0.2);
    }
  });
  it('todas as poses mudam suavemente', () => {
    const half = blendPose(POSES.asleep, POSES.lunge, 0.5);
    expect(half.spine).toBeCloseTo((POSES.asleep.spine + POSES.lunge.spine) / 2);
    for (const s of Object.keys(POSES) as TState[]) { const v = new TwistedView([mk(s)]); v.update(0.05, { x: 3, y: 0, z: 5 }); }
  });
  it('some quando está em outro andar ou longe', () => {
    const e = mk('chase'), v = new TwistedView([e]);
    v.update(0.05, { x: 3, y: 3.5, z: 4 }); expect(v.group.children[0].visible).toBe(false);
    v.update(0.05, { x: 3, y: 0, z: 6 }); expect(v.group.children[0].visible).toBe(true);
  });
});

describe('Lâmina Mortal: modelo e poses', () => {
  const lamina = parseBB(JSON.parse(rawLamina));
  const stand = (s: TState, secs = 1.5, walk = 0) => { const e = mk(s, 'lamina'); e.yaw = 0; const v = new TwistedView([e]); for (let k = 0; k < secs * 60; k++) { e.t += 1 / 60; e.z += walk / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); } v.group.updateMatrixWorld(true); return { e, v }; };
  const tip = (v: TwistedView, e: Twisted, s: string) => v.bonePos(0, 'garra_' + s, new THREE.Vector3()).sub(new THREE.Vector3(e.x, e.y, e.z));
  it('o arquivo tem todos os ossos do contrato, nenhum girado, lâminas no lugar das mãos e nenhum dedo', () => {
    expect(ossosFaltando(lamina.bones.map((b) => b.name))).toEqual([]); expect(ossosGirados(lamina.bones)).toEqual([]);
    for (const s of ['esq', 'dir']) { expect(lamina.bones.some((b) => b.name === 'garra_' + s), s).toBe(true); expect(lamina.cubes.filter((c) => c.name.startsWith(`garra_${s}_`)).length, s).toBe(3); }
    expect(lamina.bones.some((b) => b.name.startsWith('dedo_'))).toBe(false);
  });
  it('ela usa o próprio modelo; o Retorcido continua com as mãos', () => {
    const a = mk('chase'), b = mk('chase', 'lamina'), v = new TwistedView([a, b]);
    expect(v.bonePos(1, 'garra_esq', new THREE.Vector3()).length()).toBeGreaterThan(0); expect(v.bonePos(0, 'garra_esq', new THREE.Vector3()).length()).toBe(0);
  });
  it('em pé, parada ou correndo, as lâminas apontam para a frente e não entram no chão', () => {
    for (const s of ['chase', 'home', 'dodge', 'recover', 'windup', 'recoil', 'flee'] as TState[]) for (const walk of [0, 3.6]) {
      const e = mk(s, 'lamina'); e.yaw = 0; const v = new TwistedView([e]);
      for (let k = 0; k < 150; k++) { e.t += 1 / 60; e.z += walk / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); if (k > 60) for (const sd of ['esq', 'dir']) expect(tip(v, e, sd).y, `${s} ${walk} ${sd} q${k}`).toBeGreaterThan(0.03); }
    }
  });
  it('a ceifada dela: as duas lâminas sobem acima dos ombros e descem cruzando à frente', () => {
    const e = mk('ceifar', 'lamina'); e.yaw = 0; const v = new TwistedView([e]);
    let top = 0, cross = Infinity, low = Infinity, ahead = 0;
    for (let k = 0; k < 36; k++) {
      e.t += 1 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 });
      const l = tip(v, e, 'dir'), r = tip(v, e, 'esq');   // the model's "esq" is the game's −x side
      if (e.t < 0.3) top = Math.max(top, Math.min(l.y, r.y));
      if (e.t > 0.3) { cross = Math.min(cross, Math.abs(l.x - r.x)); low = Math.min(low, l.y, r.y); ahead = Math.max(ahead, Math.min(l.z, r.z)); }
    }
    expect(top).toBeGreaterThan(1.5); expect(cross).toBeLessThan(0.25); expect(low).toBeGreaterThan(0); expect(ahead).toBeGreaterThan(0.5);
  });
  it('fugindo e descansando ela tem pose própria: corre curvada e deita no chão', () => {
    const run = stand('flee', 1.5, 5), box = new THREE.Box3().setFromObject(run.v.group, true); expect(box.max.y).toBeGreaterThan(1.0);
    const rest = stand('rest', 2.5), low = new THREE.Box3().setFromObject(rest.v.group, true); expect(low.max.y).toBeLessThan(0.8); expect(low.min.y).toBeGreaterThan(-0.2);
  });
});

describe('escopeta: arma na mão', () => {
  it('abre na recarga e fecha no fim', () => {
    expect(breakAngle(0)).toBe(0);
    expect(breakAngle(RELOAD_TIME * 0.5)).toBeGreaterThan(0.5);
    expect(breakAngle(0.0001)).toBeLessThan(0.01);
  });
  it('fica dentro do raio do corpo (não atravessa paredes)', () => {
    const s = new ShotgunView(); s.update(0.016, { loaded: 2, reserve: 10, reloading: 0, cooldown: 0 }, false, false, true);
    s.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    s.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material.opacity !== 0) box.expandByObject(o); });
    expect(box.min.z).toBeGreaterThan(-0.3);
  });
});

describe('Retorcido: fluidez', () => {
  /** every joint angle and the root position, flattened */
  const snap = (v: TwistedView) => { const out: number[] = []; v.group.traverse((o) => { if (!(o instanceof THREE.Mesh) && !(o instanceof THREE.Bone)) out.push(o.rotation.x, o.rotation.y, o.rotation.z, o.position.x, o.position.y, o.position.z); }); return out; };
  const maxJump = (a: number[], b: number[]) => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);
  const run = (e: Twisted, v: TwistedView, secs: number, vx = 0) => {
    let worst = 0, prev = snap(v);
    for (let k = 0; k < secs * 60; k++) { e.x += vx / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); const cur = snap(v); worst = Math.max(worst, maxJump(prev, cur) - Math.abs(vx) / 60); prev = cur; }
    return worst;
  };
  it('troca de estado sem saltos: nenhuma junta pula de um quadro para o outro', () => {
    // a lunge and a shot hit are violent on purpose: they may move faster, but still never snap
    for (const [a, b, lim] of [['chase', 'windup', 0.15], ['windup', 'lunge', 0.3], ['lunge', 'recover', 0.15], ['chase', 'recoil', 0.3], ['asleep', 'waking', 0.15], ['chase', 'down', 0.2], ['down', 'rising', 0.15], ['dodge', 'chase', 0.15]] as [TState, TState, number][]) {
      const e = mk(a), v = new TwistedView([e]);
      run(e, v, 2, MOVING(a));
      e.state = b; e.t = 0;
      const worst = run(e, v, 1.5);
      expect(worst, `${a} → ${b}`).toBeLessThan(lim);
    }
  });
  it('no mesmo estado ele se mexe de leve, sem tremedeira', () => {
    for (const s of Object.keys(POSES) as TState[]) {
      const e = mk(s); e.yaw = s === 'dodge' ? 0 : Math.PI / 2; const v = new TwistedView([e]); run(e, v, 1, MOVING(s)); // forward, or sideways when dodging
      // running legs swing fast (up to ~10 rad/s at the hip); standing still everything stays slow
      expect(run(e, v, 3, MOVING(s)), s).toBeLessThan(MOVING(s) ? 0.25 : 0.1);   // the jerks are random: leave them room
    }
  });
  it('os passos acompanham o chão: parado não anda, e o dobro da velocidade dá o dobro de passos', () => {
    const hipSwings = (speed: number) => {
      const e = mk('chase'); e.yaw = Math.PI / 2; const v = new TwistedView([e]); run(e, v, 1, speed); // walks forward along +x
      const leg = () => v.group.getObjectByName('legR')!.rotation.x;
      let crossings = 0, last = 0, mean = 0; const vals: number[] = [];
      for (let k = 0; k < 180; k++) { e.x += speed / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); vals.push(leg()); }
      mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      for (const x of vals) { const s = Math.sign(x - mean); if (s && last && s !== last) crossings++; if (s) last = s; }
      const amp = Math.max(...vals) - Math.min(...vals);
      return { crossings, amp };
    };
    const still = hipSwings(0), slow = hipSwings(1.8), fast = hipSwings(3.6);
    expect(still.amp).toBeLessThan(0.15);
    expect(fast.amp).toBeGreaterThan(0.4);
    expect(fast.crossings / slow.crossings).toBeGreaterThan(1.5);
  });
});
const MOVING = (s: TState) => (s === 'chase' ? 3.6 : s === 'home' ? 1.6 : s === 'dodge' ? 2.4 : 0);

describe('Retorcido: pés e pernas (revisão)', () => {
  const foot = (v: TwistedView, name: string) => { v.group.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(v.group.getObjectByName(name)!.matrixWorld); };
  it('pé direito fica à direita e o esquerdo à esquerda (pernas não cruzam)', () => {
    for (const s of ['chase', 'dodge'] as TState[]) {
      const e = mk(s); e.yaw = 0; const v = new TwistedView([e]);
      for (let k = 0; k < 90; k++) v.update(1 / 60, { x: 0, y: 0, z: 0 });
      // model +x is the creature's left when it faces +z… whichever: the two feet sit on their own hip's side
      expect(foot(v, 'legREnd').x - e.x, s).toBeGreaterThan(0.06);
      expect(foot(v, 'legLEnd').x - e.x, s).toBeLessThan(-0.06);
    }
  });
  it('andando de lado (desviando), o pé apoiado não escorrega nem entra no chão', () => {
    const e = mk('dodge'); e.yaw = 0; const v = new TwistedView([e]);
    let worst = 0, low = 0, prev: THREE.Vector3 | null = null;
    for (let k = 0; k < 240; k++) {
      e.x += 2.4 / 60; v.update(1 / 60, { x: e.x, y: 0, z: 0 });
      const f = foot(v, 'legREnd'); low = Math.min(low, f.y);
      if (k > 90 && prev && f.y < 0.003 && prev.y < 0.003) worst = Math.max(worst, Math.hypot(f.x - prev.x, f.z - prev.z) * 60);
      prev = f;
    }
    expect(worst).toBeLessThan(0.6); // m/s of slide while planted
    expect(low).toBeGreaterThan(-0.03);
  });
  it('ao parar no meio do passo, os dois pés voltam ao chão', () => {
    const e = mk('chase'); e.yaw = 0; const v = new TwistedView([e]);
    for (let k = 0; k < 47; k++) { e.z += 3.6 / 60; v.update(1 / 60, { x: e.x, y: 0, z: e.z }); }
    for (let k = 0; k < 90; k++) v.update(1 / 60, { x: e.x, y: 0, z: e.z });
    expect(foot(v, 'legREnd').y).toBeLessThan(0.05); expect(foot(v, 'legLEnd').y).toBeLessThan(0.05);
  });
  it('correndo, os braços balançam de verdade', () => {
    const e = mk('chase'); e.yaw = 0; const v = new TwistedView([e]); const a: number[] = [];
    for (let k = 0; k < 240; k++) { e.z += 3.6 / 60; v.update(1 / 60, { x: e.x, y: 0, z: e.z }); if (k > 90) a.push(v.group.getObjectByName('armR')!.rotation.x); }
    expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(0.5);
  });
  it('voltando a aparecer (estava longe), já está na pose do estado atual', () => {
    const e = mk('asleep'); const v = new TwistedView([e]);
    for (let k = 0; k < 30; k++) v.update(1 / 60, { x: 3, y: 0, z: 4 });
    v.update(1 / 60, { x: 100, y: 0, z: 100 }); e.state = 'chase'; e.t = 5;
    v.update(1 / 60, { x: 3, y: 0, z: 6 });
    v.group.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(v.group, true).max.y).toBeGreaterThan(1.3);
  });
});

describe('Retorcido: modelo do Blockbench', () => {
  const MODEL = parseBB(JSON.parse(raw));
  const run = (v: TwistedView, e: Twisted, secs: number) => { for (let k = 0; k < secs * 60; k++) { e.t += 1 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); } };
  /** a bone's place in his own frame: side (+ = his left… the +x of yaw 0), height, forward */
  const at = (v: TwistedView, e: Twisted, bone: string) => {
    const p = v.bonePos(0, bone, new THREE.Vector3()), dx = p.x - e.x, dz = p.z - e.z, s = Math.sin(e.yaw), c = Math.cos(e.yaw);
    return { side: dx * c - dz * s, y: p.y - e.y, fwd: dx * s + dz * c };
  };
  it('cada Retorcido é uma malha só, presa aos ossos do arquivo', () => {
    const v = new TwistedView([mk('chase'), { ...mk('asleep'), id: 1 }]); const meshes: THREE.Object3D[] = [];
    v.group.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    expect(meshes.length).toBe(2); expect(meshes.every((m) => m instanceof THREE.SkinnedMesh)).toBe(true);
  });
  it('perseguindo, a lâmina aponta para a frente, acima do chão e abaixo do teto', () => {
    const e = mk('chase'), v = new TwistedView([e]); run(v, e, 2);
    const tip = at(v, e, 'lamina_ponta'), neck = at(v, e, 'cabeca');
    expect(tip.fwd).toBeGreaterThan(neck.fwd + 0.35); expect(tip.y).toBeGreaterThan(0.4); expect(tip.y).toBeLessThan(2.3);
  });
  it('os ossos seguem as juntas: mão e pé do arquivo ficam onde a animação os põe', () => {
    const e = mk('chase'), v = new TwistedView([e]); for (let k = 0; k < 90; k++) { e.z += 3.6 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); }
    v.group.updateMatrixWorld(true);
    for (const [joint, bone] of [['legLEnd', 'pe_esq'], ['legREnd', 'pe_dir'], ['armLEnd', 'mao_esq'], ['armREnd', 'mao_dir'], ['head', 'cabeca']]) {
      const j = new THREE.Vector3().setFromMatrixPosition(v.group.getObjectByName(joint)!.matrixWorld);
      expect(v.bonePos(0, bone, new THREE.Vector3()).distanceTo(j), bone).toBeLessThan(1e-3);
    }
  });
  it('ceifada: a lâmina recua e depois varre de um lado ao outro, à frente dele', () => {
    const e = mk('chase'), v = new TwistedView([e]); run(v, e, 1);
    e.state = 'ceifar'; e.t = 0; const side: number[] = [], fwd: number[] = [];
    for (let k = 0; k < 42; k++) { e.t += 1 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); const p = at(v, e, 'lamina_ponta'); side.push(p.side); fwd.push(p.fwd); }
    expect(Math.min(...side)).toBeLessThan(-0.2); expect(Math.max(...side)).toBeGreaterThan(0.2);
    expect(side.indexOf(Math.min(...side))).not.toBe(side.indexOf(Math.max(...side)));
    expect(Math.max(...fwd.slice(18))).toBeGreaterThan(0.5);
  });
  it('nocauteado e dormindo, a lâmina fica rente ao chão', () => {
    for (const s of ['down', 'asleep'] as TState[]) { const e = mk(s), v = new TwistedView([e]); run(v, e, 2); expect(at(v, e, 'lamina_ponta').y, s).toBeLessThan(0.7); }
  });
  it('mover um pivô no arquivo move a junta no jogo', () => {
    const moved: BBModel = { ...MODEL, bones: MODEL.bones.map((b) => (b.name === 'cabeca' ? { ...b, origin: [b.origin[0], b.origin[1] + 4, b.origin[2]] } : b)) };
    const a = new TwistedView([mk('home')]), b = new TwistedView([mk('home')], moved);
    expect(b.group.getObjectByName('head')!.position.y - a.group.getObjectByName('head')!.position.y).toBeCloseTo(0.25, 3);
  });
  it('modelo sem ossos do contrato, ou vazio, não derruba em nenhum estado', () => {
    const cut = new Set(['antebraco_esq', 'lamina', 'pe_dir']), gone = new Set<number>();
    MODEL.bones.forEach((b, i) => { if (cut.has(b.name) || gone.has(b.parent)) gone.add(i); });
    const keep = MODEL.bones.map((b, i) => ({ b, i })).filter(({ i }) => !gone.has(i)), map = new Map(keep.map(({ i }, k) => [i, k]));
    const slim: BBModel = { ...MODEL, bones: keep.map(({ b }) => ({ ...b, parent: b.parent < 0 ? -1 : map.get(b.parent)! })), cubes: MODEL.cubes.filter((c) => map.has(c.bone)).map((c) => ({ ...c, bone: map.get(c.bone)! })) };
    const empty: BBModel = { name: '', width: 16, height: 16, bones: [], cubes: [], textures: [] };
    for (const m of [slim, empty]) expect(() => {
      for (const s of Object.keys(POSES) as TState[]) { const e = mk(s), v = new TwistedView([e], m); run(v, e, 0.3); v.bonePos(0, 'lamina_ponta', new THREE.Vector3()); v.dispose(); }
    }).not.toThrow();
  });
});

describe('Retorcido: braços', () => {
  const stand = (s: TState, secs = 1.5) => { const e = mk(s); e.yaw = 0; const v = new TwistedView([e]); for (let k = 0; k < secs * 60; k++) { e.t += 1 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); } v.group.updateMatrixWorld(true); return { e, v }; };
  /** a joint's place in his own frame (yaw 0): x to his +x side, y up, z forward */
  const J = (v: TwistedView, e: Twisted, name: string, at = new THREE.Vector3()) => at.applyMatrix4(v.group.getObjectByName(name)!.matrixWorld).sub(new THREE.Vector3(e.x, e.y, e.z));
  it('abrem para fora: cada mão fica do lado de fora do seu ombro, nunca cruzada sobre o corpo', () => {
    for (const s of ['chase', 'home', 'dodge', 'windup', 'recover', 'recoil'] as TState[]) {
      const { e, v } = stand(s);
      expect(J(v, e, 'armREnd').x - J(v, e, 'armR').x, `${s} dir`).toBeGreaterThan(0.03);
      expect(J(v, e, 'armLEnd').x - J(v, e, 'armL').x, `${s} esq`).toBeLessThan(-0.03);
    }
  });
  it('curvado, os braços pendem a prumo ou à frente: a mão nunca fica para trás do ombro', () => {
    for (const s of ['chase', 'home', 'dodge', 'recover'] as TState[]) {
      const { e, v } = stand(s);
      for (const a of ['armL', 'armR']) { expect(J(v, e, a + 'End').z - J(v, e, a).z, `${s} ${a}`).toBeGreaterThan(-0.12); if (s !== 'dodge') expect(J(v, e, a).y - J(v, e, a + 'End').y, `${s} ${a}`).toBeGreaterThan(0.35); }   // dodging, he holds them wide
    }
  });
  it('no bote os braços vão à frente, na altura do peito, sem dar a volta por cima', () => {
    const { e, v } = stand('lunge', 0.5);
    for (const a of ['armL', 'armR']) { expect(J(v, e, a + 'End').z - J(v, e, a).z, a).toBeGreaterThan(0.5); expect(Math.abs(J(v, e, a + 'End').y - J(v, e, a).y), a).toBeLessThan(0.75); }
  });
  it('os dedos fecham em garra: para trás da mão (a palma olha para trás e, com o braço estendido, para baixo)', () => {
    const { v } = stand('chase');
    for (const a of ['armL', 'armR']) {
      const hand = v.group.getObjectByName(a + 'End')!, tip = new THREE.Vector3(0, 0.2, 0).applyMatrix4(v.group.getObjectByName(a + 'Finger2')!.matrixWorld);
      expect(hand.worldToLocal(tip).z, a).toBeGreaterThan(0.05);   // a limb joint hangs flipped: its +z is the back of the hand's side
    }
  });
  it('nocauteado, de costas: os braços ficam abertos no chão ao lado do corpo, sem cruzar nem passar da cabeça', () => {
    const { e, v } = stand('down', 2);
    const hips = J(v, e, 'hips');
    for (const [a, sd] of [['armL', -1], ['armR', 1]] as const) {
      const sh = J(v, e, a), hand = J(v, e, a + 'End'), elbow = J(v, e, a + 'Mid');
      expect((hand.x - sh.x) * sd, a + ' aberto').toBeGreaterThan(0.3);
      expect((elbow.x - sh.x) * sd, a + ' cotovelo').toBeGreaterThan(0.1);
      expect(Math.abs(hand.z - hips.z), a + ' ao lado do corpo').toBeLessThan(Math.abs(sh.z - hips.z));
      expect(hand.y, a + ' no chão').toBeGreaterThan(0); expect(hand.y, a + ' no chão').toBeLessThan(0.4);
    }
  });
  it('andando, o braço balança sem cruzar para o outro lado do corpo', () => {
    const e = mk('chase'); e.yaw = 0; const v = new TwistedView([e]);
    for (let k = 0; k < 240; k++) { e.z += 3.6 / 60; e.t += 1 / 60; v.update(1 / 60, { x: 0, y: 0, z: 0 }); if (k > 60) { v.group.updateMatrixWorld(true); expect(J(v, e, 'armREnd').x, `q ${k}`).toBeGreaterThan(0.1); expect(J(v, e, 'armLEnd').x, `q ${k}`).toBeLessThan(-0.1); } }
  });
});
