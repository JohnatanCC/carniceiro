import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Game, GameEvent } from '../sim/game';
import type { Controls } from '../controls';
import type { AudioEngine } from '../audio';
import { makeTextures } from './textures';
import { buildWorld } from './world';
import { Dynamic } from './objects';
import { Flicker } from './flicker';
import { MonsterView } from './carniceiro';
import { FogView } from './fogView';
import { HandsView } from './hands';
import { ScreenPass } from './ps2';
import { CameraRig } from './cameraFx';
import { ScreenFx } from './screenFx';
import { MAX_HP } from '../sim/game';
import { wrapAngle } from './anim';
import { TwistedView } from './twisted';
import { ShotgunView } from './shotgun';
import { ZeladorView, zelAnimAI, type ZeladorLike } from './zelador';
import { WiresView, WireVeil } from './wires';
import { MUSICA } from '../zelMusica';
import { CARNE } from '../carnMusica';
import { ZMORTE_SECS, ZM_DIST, ZM_ROSTO, ZM_PEITO, zmAnim, zmErgue, zmArames, zmEscuro, zmEventos, zmOlhar } from './zeladorMorte';
import { terrorBand } from '../terror';
import { bandaNaDificuldade } from '../sim/dificuldade';
import { FIM_SIMPLES, MORTE_SECS, foiOCarniceiro, podePular } from './carniceiro/morte';

const FOG = 0x101417, FACE = new THREE.Vector3(), HAND = new THREE.Vector3();
interface Props { game: Game; controls: Controls; audio: AudioEngine; paused: boolean; onEnd: (r: 'dead' | 'escaped') => void }
interface Rig { /** O Zelador hunts in place of the Carniceiro: his body, and the wire */ zv: ZeladorView | null; zm: ZeladorLike; wires: WiresView; /** his kill (zeladorMorte.ts): where he stands for it, seconds in, the wire over the screen */ zkill: { x: number; z: number; yaw: number } | null; zT: number; veil: WireVeil; flick: Flicker; dyn: Dynamic; mv: MonsterView; fog: FogView; hands: HandsView; tw: TwistedView; gun: ShotgunView; screen: ScreenPass; cam: CameraRig; fx: ScreenFx; spot: THREE.SpotLight; deathT: number; /** the Carniceiro killed: his scene plays (morte.ts) */ kill: boolean; /** a key or click asked to skip it */ skip: boolean; ended: boolean; look: { yaw: number; pitch: number }; time: number }

function Scene({ game, controls, audio, paused, onEnd }: Props) {
  const { scene, camera, gl } = useThree();
  const rig = useRef<Rig | null>(null), pausedRef = useRef(paused);
  pausedRef.current = paused;
  useEffect(() => {
    const tex = makeTextures(), world = buildWorld(game.map, tex), dyn = new Dynamic(game, world.light, tex), mv = new MonsterView(tex, game.map), fog = new FogView(game.map, world.light, tex), hands = new HandsView(game, tex.smoke), tw = new TwistedView(game.twisted.list), gun = new ShotgunView(game.sonhador);
    const zv = game.kind === 'zelador' ? new ZeladorView() : null, wires = new WiresView(), veil = new WireVeil();
    camera.add(veil.group);
    mv.group.visible = !zv; if (zv) { scene.add(zv.group); audio.warm(MUSICA); } else audio.warmMusica(CARNE); scene.add(wires.group);
    gl.localClippingEnabled = true;
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.095);
    const spot = new THREE.SpotLight(0xfff0d8, 34, 24, 0.5, 0.85, 1.6); spot.position.set(0.22, -0.18, 0.05); spot.target.position.set(0.02, -0.06, -1);
    const near = new THREE.PointLight(0xaab4bd, 0.35, 4.5, 2);
    camera.add(spot, spot.target, near, gun.group);
    scene.add(world.group, dyn.group, mv.group, fog.group, hands.group, tw.group, camera);
    controls.yaw = game.player.yaw; controls.pitch = 0;
    rig.current = { zv, zm: { x: 0, y: 0, z: 0, yaw: 0, anim: 'parado' }, wires, zkill: null, zT: 0, veil, flick: new Flicker(), dyn, mv, fog, hands, tw, gun, screen: new ScreenPass(), cam: new CameraRig(), fx: new ScreenFx(), spot, deathT: 0, kill: false, skip: false, ended: false, look: { yaw: controls.yaw, pitch: 0 }, time: 0 };
    (window as unknown as Record<string, unknown>).__dbg = { game, controls, scene, camera, gl, rig };
    // any key or click skips the kill scene, once the scream is over (a key held down since before does not count)
    const skip = (e: Event) => { const r = rig.current; if ((e as KeyboardEvent).repeat) return; if (r && (r.kill || r.zkill) && game.status === 'dead' && podePular(r.zkill ? r.zT : r.mv.deathT, pausedRef.current)) r.skip = true; };
    window.addEventListener('keydown', skip); window.addEventListener('pointerdown', skip);
    return () => {
      window.removeEventListener('keydown', skip); window.removeEventListener('pointerdown', skip);
      scene.remove(world.group, dyn.group, mv.group, fog.group, hands.group, tw.group, camera); hands.dispose(); tw.dispose(); gun.dispose(); if (zv) { scene.remove(zv.group); zv.dispose(); } scene.remove(wires.group); wires.dispose(); camera.remove(veil.group); veil.dispose(); audio.terror(null); rig.current?.screen.dispose(); camera.remove(spot, spot.target, near, gun.group);
      world.dispose(); dyn.dispose(); mv.dispose(); Object.values(tex).forEach((t) => t.dispose()); audio.stopAllLoops(); audio.chaseEnd(0.3); rig.current = null;
    };
  }, [game, scene, camera, gl, controls, audio]);

  useFrame((_, delta) => {
    const r = rig.current; if (!r) return;
    const dt = Math.min(delta, 0.1), p = game.player, m = game.monster, zel = !!r.zv;
    if (!paused && game.status === 'playing') {
      const input = controls.read(), n = Math.max(1, Math.ceil(dt / (1 / 60)));
      for (let k = 0; k < n; k++) { game.update(dt / n, input); input.interactPressed = false; input.skillPressed = false; input.firePressed = false; input.reloadPressed = false; }
    }
    const pos = (e: GameEvent, up = 1): [number, number, number] => [e.x ?? p.x, (e.y ?? p.y) + up, e.z ?? p.z];
    const grito = (e: GameEvent) => (e.kind === 'lamina' ? 'lamGrito' : 'retGrito');
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    /** 1 at the player, 0 at `range` m or on another floor: how much a thud nearby shakes the view */
    const near = (e: GameEvent, range: number) => (e.x === undefined || Math.abs((e.y ?? p.y) - p.y) > 1.5 ? 0 : Math.max(0, 1 - Math.hypot(e.x - p.x, (e.z ?? p.z) - p.z) / range));
    for (const e of game.events) {
      r.mv.onEvent(e); r.dyn.onEvent(e);
      switch (e.type) {
        case 'step': audio.play('step', null, e.kind === 'sneak' ? 0.1 : e.kind === 'run' ? 0.5 : 0.28, rnd(0.9, 1.12)); break;
        case 'glass': audio.play('glass', null, 0.9, rnd(0.9, 1.1)); break;
        case 'mstep': audio.play('gosma', pos(e, 0.2), 0.3, rnd(0.8, 1.1)); r.cam.shake(near(e, 9) * 0.12); break;   // no feet: flesh settling into the goo, kept low
        // the Pesadelo: he vanished from the chase (a scream where he was), to come out of the locker nearest the dreamer
        case 'pesTeleporte': audio.play('scream3', pos(e, 1.8), 1.1, 0.75, true); break;
        case 'lockerShake': audio.play('locker_shake', pos(e), 1.3); break;
        case 'lockStruggle': audio.play('lock_struggle', pos(e), 1.4); break;
        case 'lockerBurst': r.cam.shake(near(e, 10) * 0.5); audio.play('locker_burst', pos(e), 1.5); audio.play('scream2', pos(e), 1.1); break;
        case 'lockBreak': audio.play('lock_break', pos(e), 1.2); break;
        case 'lockPlace': audio.play('lock_place', null, 0.8); break;
        case 'growlStart': audio.loop('growl', 'growl', pos(e), 1.5); break;
        case 'growlStop': audio.stopLoop('growl'); break;
        case 'chaseStart': if (zel) break; audio.play(Math.random() < 0.5 ? 'scream1' : 'scream3', pos(e, 1.8), 1.2); break;
        case 'chaseEnd': audio.chaseEnd(); break;
        // the Zelador has no voice: the blade's weight in the air and a breath forced out; his music is the terror radius below
        case 'swing': audio.play(zel ? 'zelGolpe' : 'roar2', pos(e, 1.8), 1.0, rnd(0.9, 1.1)); break;
        case 'palletHit': case 'stun': audio.play(zel ? 'zelGolpe' : 'roar1', pos(e, 1.8), 1.0, zel ? 0.6 : 1); break;
        case 'wire': audio.play('arame', null, 1.0, rnd(0.9, 1.1)); r.cam.shake(0.25); break;
        case 'wireBurst': audio.play('zelRajada', pos(e, 0.3), 1.1, rnd(0.95, 1.05)); r.cam.shake(near(e, 8) * 0.3); break;
        case 'fenceDown': audio.play('arame', pos(e, 1.2), 1.2, rnd(0.6, 0.7)); audio.play('arameSobe', pos(e, 1.2), 0.9, 0.7); break;
        case 'wireUp': audio.play('arameSobe', pos(e, 0.3), 0.8, rnd(0.9, 1.15)); break;
        case 'hit': audio.play('hit', null, 1); r.cam.hit(e.x ?? m.x, e.z ?? m.z); r.fx.hit(); break;
        case 'death': r.kill = !zel && foiOCarniceiro(e, m);
          if (zel && foiOCarniceiro(e, m)) {
            // his kill: he stands square in front of the dreamer, wherever the blow came from
            const dx = m.x - p.x, dz = m.z - p.z, h = Math.hypot(dx, dz), ux = h > 0.05 ? dx / h : -Math.sin(controls.yaw), uz = h > 0.05 ? dz / h : -Math.cos(controls.yaw);
            r.zkill = { x: p.x + ux * ZM_DIST, z: p.z + uz * ZM_DIST, yaw: Math.atan2(-ux, -uz) }; r.zT = 0;
          } r.cam.hit(e.x ?? m.x, e.z ?? m.z); r.fx.hit(); audio.play('jumpscare', null, 1.3); audio.chaseEnd(1.8); audio.stopAllLoops(); break;
        case 'skillWarn': audio.play('skill_warn', null, 0.8); break;
        case 'skillGood': audio.play('skill_good', null, 0.7); break;
        case 'skillFail': audio.play('skill_fail', null, 1); r.cam.shake(0.45); break;
        case 'pickup': audio.play(e.kind === 'key' ? 'key' : 'pickup', null, 0.8); break;
        case 'healed': audio.play('pickup', null, 0.6); break;
        case 'search': audio.play('search', null, 0.55); break;
        case 'palletDrop': audio.play('pallet_drop', pos(e), 1.3); r.cam.shake(near(e, 8) * 0.35); break;
        case 'palletBreak': audio.play('pallet_break', pos(e), 1.3); r.cam.shake(near(e, 10) * 0.45); break;
        case 'vault': audio.play('vault', null, 0.7); break;
        case 'ceilingArrive': audio.loop('drip', 'drip', pos(e, 3), 1.1); break;
        case 'ceilingDrop': audio.play('scream1', pos(e, 2.5), 1.4); r.cam.shake(near(e, 10) * 0.55); break;
        case 'ceilingLeave': audio.stopLoop('drip'); break;
        case 'handScratch': audio.play('hand_scratch', pos(e, 0.6), 0.7, rnd(0.85, 1.15)); break;
        case 'handEmerge': audio.play('hand_scratch', pos(e, 0.6), 0.9, rnd(0.6, 0.75)); break;
        case 'handGrab': audio.play('hand_grab', null, 1.2, rnd(0.9, 1.05)); r.cam.shake(0.7); r.fx.hit(); break;
        case 'handRetract': audio.play('hand_scratch', pos(e, 0.6), 0.8, 1.6); break;
        case 'shot': r.gun.onShot(); r.cam.recoil(); audio.play('shotgun', null, 1.1, rnd(0.95, 1.05)); break;
        case 'reloadStart': audio.play('gun_open', null, 0.8); break;
        case 'reloaded': audio.play('gun_close', null, 0.9); break;
        case 'dryFire': audio.play('dry_fire', null, 0.8); break;
        case 'shell': audio.play('pickup', null, 0.5, 1.4); break;
        // the Retorcido has no mouth: bone and blade (sfx.ts), nothing shared with the Carniceiro
        // the Retorcidos' voice: a deep roar (the Lâmina Mortal's deeper, with steel in it) that carries, so they are heard coming
        case 'twistedWake': audio.play('retAcorda', pos(e, 0.6), 1.0, rnd(0.92, 1.06)); audio.play(grito(e), pos(e, 1.5), 1.2, rnd(0.95, 1.05), true); break;
        case 'twistedCry': audio.play(grito(e), pos(e, 1.5), 1.1, rnd(0.9, 1.08), true); break;
        case 'twistedRise': audio.play('retLevanta', pos(e, 0.6), 0.9, rnd(0.92, 1.06)); audio.play(grito(e), pos(e, 1.2), 0.9, rnd(0.85, 0.95), true); break;
        case 'twistedLunge': audio.play('retBote', pos(e, 1.4), 0.9, rnd(0.95, 1.08)); audio.play(grito(e), pos(e, 1.5), 1.1, rnd(1.05, 1.15), true); break;
        case 'twistedSlash': audio.play('ceifada', pos(e, 1.4), 0.9, rnd(0.97, 1.03)); break;   // its ring is timed to the cut: keep the rate near 1
        case 'twistedHurt': audio.play('retDor', pos(e, 1.4), 1.0, rnd(0.9, 1.1)); audio.play(grito(e), pos(e, 1.5), 0.7, rnd(1.1, 1.25), true); break;
        case 'twistedDown': audio.play('retCai', pos(e, 0.5), 1.0, rnd(0.92, 1.05)); audio.play('retAgonia', pos(e, 0.8), 1.0, e.kind === 'lamina' ? rnd(0.75, 0.82) : rnd(0.95, 1.05), true); break;
        case 'twistedFlee': audio.play('retBote', pos(e, 1.2), 0.85, rnd(1.25, 1.4)); audio.play('lamGrito', pos(e, 1.5), 1.0, rnd(0.8, 0.88), true); break;   // the Lâmina Mortal turns tail, howling
        case 'twistedRest': audio.play('retCai', pos(e, 0.4), 0.5, rnd(1.1, 1.2)); break;      // and lies down to mend, far off
        case 'tstep': audio.play('retPasso', pos(e, 0.1), 0.75, rnd(0.9, 1.15)); break;
        case 'exitOpen': audio.play('exit_open', null, 1); audio.chaseEnd(1); audio.stopAllLoops(); break;
      }
    }
    game.events.length = 0;
    if (p.action?.kind === 'heal') audio.loop('heal', 'heal', null, 0.5); else audio.stopLoop('heal', 0.15);

    // tension: how close the Carniceiro is (drives the music, the flashlight and the screen)
    const d = Math.hypot(m.x - p.x, m.z - p.z) + Math.abs(m.y - p.y) * 3;
    const tension = game.status === 'playing' && !paused ? Math.max(0, Math.min(1, 1 - d / 30)) * (m.onCeiling ? 0.65 : 1) : 0;
    // camera: bob, lean, breathing, shake, fov, the fall on death (cameraFx.ts)
    const dead = game.status === 'dead', fdt = paused ? 0 : dt;
    const killing = dead && r.kill, kt0 = r.mv.deathT;
    if (dead) { r.deathT += fdt; controls.pitch *= Math.max(0, 1 - fdt * 6); }
    if (killing) r.cam.kill(kt0, r.mv.rig.bonePos('cabeca_topo', FACE));
    const zk = dead && r.zv ? r.zkill : null, zt0 = r.zT;
    if (zk && r.zv) {
      r.zT += fdt;
      // the fist goes for the dreamer's eyes and the blade for their chest, which rises with them
      const ey = camera.position.y;
      Object.assign(r.zm, { x: zk.x, y: p.y, z: zk.z, yaw: zk.yaw, anim: zmAnim(r.zT), alvo: { rosto: { x: p.x, y: ey - ZM_ROSTO, z: p.z }, peito: { x: p.x, y: ey - ZM_PEITO, z: p.z } } });
      r.zv.update(fdt, r.zm);
      r.zv.bonePos('cabeca', FACE).setY(FACE.y + 0.12); FACE.y += (r.zv.bonePos('mao_dir', HAND).y - FACE.y) * zmOlhar(r.zT);   // the eyes drop to the blade, still on him
      r.cam.impale(r.zT, FACE, zmErgue(r.zT));
      for (const e of zmEventos(zt0, r.zT)) {
        if (e === 'soco') { audio.play('hit', null, 1); audio.play('baque', null, 0.7, 1.3); r.cam.hit(zk.x, zk.z); r.fx.hit(); }
        else if (e === 'finca') { audio.play('golpe', null, 1.1, 0.85); audio.play('zelGolpe', null, 0.9); r.cam.jolt(); r.cam.shake(0.5); r.fx.hit(); }
        else if (e === 'ergue') audio.play('zelGolpe', null, 0.8, 0.6);
        else { audio.play('arameSobe', null, 0.7, rnd(0.8, 1.2)); audio.play('arame', null, 0.5, rnd(0.8, 1.1)); }
      }
    }
    const v = p.vault, c = r.cam.update(fdt, {
      x: p.x, y: p.y, z: p.z, yaw: controls.yaw, pitch: controls.pitch, moving: p.moving && game.status === 'playing', running: p.running, sneaking: p.sneaking,
      vault: v ? Math.min(1, v.t / v.dur) : null, held: p.held > 0, dead, hp: p.hp, maxHp: MAX_HP, tension,
    });
    camera.rotation.order = 'YXZ';
    camera.rotation.set(controls.pitch + c.pitch, controls.yaw + c.yaw, c.roll);
    camera.position.set(c.x, c.y, c.z);
    const cam = camera as THREE.PerspectiveCamera;
    if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    const turn = { yaw: fdt > 0 ? wrapAngle(controls.yaw - r.look.yaw) / fdt : 0, pitch: fdt > 0 ? (controls.pitch - r.look.pitch) / fdt : 0 };
    r.look.yaw = controls.yaw; r.look.pitch = controls.pitch; r.time += fdt;
    const sfx = r.fx.update(fdt, { hp: p.hp, maxHp: MAX_HP, tension, dead, held: p.held > 0, kill: killing ? kt0 : zk ? r.zT : undefined, dim: zk ? zmEscuro(r.zT) : 0 });
    r.veil.update(zk ? zmArames(r.zT) : 0, cam.aspect, cam.fov);
    const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
    if (r.zv) {
      if (!zk) { Object.assign(r.zm, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, anim: zelAnimAI(m) }); r.zv.update(fdt, r.zm); }
      // no footsteps: his breath, the blade grinding the floor while he drags it, and his own music by distance
      const live = game.status === 'playing', at: [number, number, number] = [r.zm.x, m.y + 1.9, r.zm.z];
      if (live || zk) { audio.loop('resp', 'zelResp', at, 1); audio.moveLoop('resp', at); } else audio.stopLoop('resp');   // through his kill he is still breathing in the dreamer's face
      if (live && m.wire?.down && m.path.length && m.state !== 'wait') { audio.loop('arr', 'zelArrasto', [m.x, m.y + 0.1, m.z], 0.7); audio.moveLoop('arr', [m.x, m.y + 0.1, m.z]); } else audio.stopLoop('arr', 0.25);
      audio.terror(live ? bandaNaDificuldade(terrorBand(d, m.chasing), game.dificuldade) : null, MUSICA);   // the Pesadelo: only the chase
    } else {
      r.mv.update(killing ? fdt : dt, m, camera, killing);
      // his own music by distance (carnMusica.ts), the chase over all
      audio.terror(game.status === 'playing' ? bandaNaDificuldade(terrorBand(d, m.chasing), game.dificuldade) : null, CARNE);
    }
    r.wires.update(game.wires.wires, game.wires.fences.flatMap((f) => f.cells.map(([cx, cz]) => ({ level: f.level, cx, cz, t: f.t }))));
    r.dyn.update(dt, camera);
    if (killing) {
      // the scene's sounds and knocks: the fall, the scissors as the hands rise, then every stab
      const kt = r.mv.deathT, at = (s: number) => kt0 < s && kt >= s;
      if (at(0.9)) { audio.play('baque', null, 1.2); r.cam.shake(0.6); }
      if (at(1.6)) audio.play('tesoura', null, 0.9);
      if (at(2.05)) audio.play('tesoura', null, 0.8, 1.15);
      for (let k = 0; k < r.mv.golpesAgora.length; k++) { if (k < 2) audio.play('golpe', null, 1, rnd(0.85, 1.15)); r.cam.jolt(); r.fx.hit(); }
    } r.hands.update(dt); r.tw.update(paused ? 0 : dt, p);
    r.gun.update(dt, game.gun, p.moving && !paused, p.running, !dead && !p.vault, turn);
    r.fog.update(dt, camera, p.y, controls.flashlight, new THREE.Vector3(fx, 0, fz));
    r.spot.intensity = controls.flashlight ? 34 * r.flick.step(paused ? 0 : dt, m.state === 'inLocker' ? tension * 0.6 : tension) : 0;
    // audio
    const cp = Math.cos(controls.pitch);
    audio.setListener([camera.position.x, camera.position.y, camera.position.z], [fx * cp, Math.sin(controls.pitch), fz * cp]);
    audio.setTension(game.dificuldade === 'pesadelo' ? 0 : tension, dt);   // the Pesadelo: no music coming closer, only the chase
    r.screen.render(gl, scene, camera, controls.ps2, sfx, r.time);
    const over = dead && (r.kill ? r.mv.deathT >= MORTE_SECS || r.skip : zk ? r.zT >= ZMORTE_SECS || r.skip : r.deathT > FIM_SIMPLES);
    if (!r.ended && (over || game.status === 'escaped')) { r.ended = true; onEnd(game.status === 'escaped' ? 'escaped' : 'dead'); }
  }, 1); // priority 1: this callback draws the frame (through the screen pass: effects + optional PS2 filter)
  return null;
}

export function GameCanvas(props: Props) {
  return (
    <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
      <Scene {...props} />
    </Canvas>
  );
}
