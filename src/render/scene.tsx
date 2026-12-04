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
import { Ps2Filter } from './ps2';
import { TwistedView } from './twisted';
import { ShotgunView } from './shotgun';

const FOG = 0x101417;
interface Props { game: Game; controls: Controls; audio: AudioEngine; paused: boolean; onEnd: (r: 'dead' | 'escaped') => void }
interface Rig { flick: Flicker; dyn: Dynamic; mv: MonsterView; fog: FogView; hands: HandsView; tw: TwistedView; gun: ShotgunView; ps2: Ps2Filter; spot: THREE.SpotLight; eye: number; bobT: number; bob: number; shake: number; deathT: number; ended: boolean }

function Scene({ game, controls, audio, paused, onEnd }: Props) {
  const { scene, camera, gl } = useThree();
  const rig = useRef<Rig | null>(null);
  useEffect(() => {
    const tex = makeTextures(), world = buildWorld(game.map, tex), dyn = new Dynamic(game, world.light, tex), mv = new MonsterView(tex, game.map), fog = new FogView(game.map, world.light, tex), hands = new HandsView(game, tex.smoke), tw = new TwistedView(game.twisted.list, { grime: tex.concrete, blood: tex.blood }), gun = new ShotgunView();
    gl.localClippingEnabled = true;
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.095);
    const spot = new THREE.SpotLight(0xfff0d8, 34, 24, 0.5, 0.85, 1.6); spot.position.set(0.22, -0.18, 0.05); spot.target.position.set(0.02, -0.06, -1);
    const near = new THREE.PointLight(0xaab4bd, 0.35, 4.5, 2);
    camera.add(spot, spot.target, near, gun.group);
    scene.add(world.group, dyn.group, mv.group, fog.group, hands.group, tw.group, camera);
    controls.yaw = game.player.yaw; controls.pitch = 0;
    rig.current = { flick: new Flicker(), dyn, mv, fog, hands, tw, gun, ps2: new Ps2Filter(), spot, eye: 1.62, bobT: 0, bob: 0, shake: 0, deathT: 0, ended: false };
    (window as unknown as Record<string, unknown>).__dbg = { game, controls, scene, camera, gl, rig };
    return () => {
      scene.remove(world.group, dyn.group, mv.group, fog.group, hands.group, tw.group, camera); hands.dispose(); tw.dispose(); gun.dispose(); rig.current?.ps2.dispose(); camera.remove(spot, spot.target, near, gun.group);
      world.dispose(); dyn.dispose(); mv.dispose(); Object.values(tex).forEach((t) => t.dispose()); audio.stopAllLoops(); audio.chaseEnd(0.3); rig.current = null;
    };
  }, [game, scene, camera, gl, controls, audio]);

  useFrame((_, delta) => {
    const r = rig.current; if (!r) return;
    const dt = Math.min(delta, 0.1), p = game.player, m = game.monster;
    if (!paused && game.status === 'playing') {
      const input = controls.read(), n = Math.max(1, Math.ceil(dt / (1 / 60)));
      for (let k = 0; k < n; k++) { game.update(dt / n, input); input.interactPressed = false; input.skillPressed = false; input.firePressed = false; input.reloadPressed = false; }
    }
    const pos = (e: GameEvent, up = 1): [number, number, number] => [e.x ?? p.x, (e.y ?? p.y) + up, e.z ?? p.z];
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    for (const e of game.events) {
      r.mv.onEvent(e); r.dyn.onEvent(e);
      switch (e.type) {
        case 'step': audio.play('step', null, e.kind === 'sneak' ? 0.1 : e.kind === 'run' ? 0.5 : 0.28, rnd(0.9, 1.12)); break;
        case 'glass': audio.play('glass', null, 0.9, rnd(0.9, 1.1)); break;
        case 'mstep': audio.play('mstep', pos(e, 0.3), 0.6, rnd(0.85, 1.05)); break;
        case 'lockerShake': audio.play('locker_shake', pos(e), 1.3); break;
        case 'lockStruggle': audio.play('lock_struggle', pos(e), 1.4); break;
        case 'lockerBurst': audio.play('locker_burst', pos(e), 1.5); audio.play('scream2', pos(e), 1.1); break;
        case 'lockBreak': audio.play('lock_break', pos(e), 1.2); break;
        case 'lockPlace': audio.play('lock_place', null, 0.8); break;
        case 'growlStart': audio.loop('growl', 'growl', pos(e), 1.5); break;
        case 'growlStop': audio.stopLoop('growl'); break;
        case 'chaseStart': audio.chaseStart(); audio.play(Math.random() < 0.5 ? 'scream1' : 'scream3', pos(e, 1.8), 1.2); break;
        case 'chaseEnd': audio.chaseEnd(); break;
        case 'swing': audio.play('roar2', pos(e, 1.8), 1.0, rnd(0.9, 1.1)); break;
        case 'palletHit': case 'stun': audio.play('roar1', pos(e, 1.8), 1.0); break;
        case 'hit': audio.play('hit', null, 1); r.shake = 0.8; break;
        case 'death': audio.play('jumpscare', null, 1.3); audio.chaseEnd(1.8); audio.stopAllLoops(); break;
        case 'skillWarn': audio.play('skill_warn', null, 0.8); break;
        case 'skillGood': audio.play('skill_good', null, 0.7); break;
        case 'skillFail': audio.play('skill_fail', null, 1); r.shake = 0.3; break;
        case 'pickup': audio.play(e.kind === 'key' ? 'key' : 'pickup', null, 0.8); break;
        case 'healed': audio.play('pickup', null, 0.6); break;
        case 'search': audio.play('search', null, 0.55); break;
        case 'palletDrop': audio.play('pallet_drop', pos(e), 1.3); break;
        case 'palletBreak': audio.play('pallet_break', pos(e), 1.3); break;
        case 'vault': audio.play('vault', null, 0.7); break;
        case 'ceilingArrive': audio.loop('drip', 'drip', pos(e, 3), 1.1); break;
        case 'ceilingDrop': audio.play('scream1', pos(e, 2.5), 1.4); break;
        case 'ceilingLeave': audio.stopLoop('drip'); break;
        case 'handScratch': audio.play('hand_scratch', pos(e, 0.6), 0.7, rnd(0.85, 1.15)); break;
        case 'handEmerge': audio.play('hand_scratch', pos(e, 0.6), 0.9, rnd(0.6, 0.75)); break;
        case 'handGrab': audio.play('hand_grab', null, 1.2, rnd(0.9, 1.05)); r.shake = 0.6; break;
        case 'handRetract': audio.play('hand_scratch', pos(e, 0.6), 0.8, 1.6); break;
        case 'shot': r.gun.onShot(); audio.play('shotgun', null, 1.1, rnd(0.95, 1.05)); r.shake = Math.max(r.shake, 0.25); break;
        case 'reloadStart': audio.play('gun_open', null, 0.8); break;
        case 'reloaded': audio.play('gun_close', null, 0.9); break;
        case 'dryFire': audio.play('dry_fire', null, 0.8); break;
        case 'shell': audio.play('pickup', null, 0.5, 1.4); break;
        case 'twistedWake': audio.play('scream2', pos(e, 0.8), 0.9, rnd(0.6, 0.7)); break;
        case 'twistedRise': audio.play('growl', pos(e, 0.8), 0.9, 1.3); break;
        case 'twistedLunge': audio.play('roar2', pos(e, 1.2), 0.9, rnd(1.35, 1.5)); break;
        case 'twistedHurt': audio.play('roar1', pos(e, 1.2), 1.0, rnd(1.4, 1.6)); break;
        case 'twistedDown': audio.play('scream3', pos(e, 0.5), 1.0, rnd(0.6, 0.7)); break;
        case 'tstep': audio.play('mstep', pos(e, 0.2), 0.3, rnd(1.3, 1.5)); break;
        case 'exitOpen': audio.play('exit_open', null, 1); audio.chaseEnd(1); audio.stopAllLoops(); break;
      }
    }
    game.events.length = 0;
    if (p.action?.kind === 'heal') audio.loop('heal', 'heal', null, 0.5); else audio.stopLoop('heal', 0.15);

    // camera
    r.eye += ((p.sneaking ? 1.15 : 1.62) - r.eye) * Math.min(1, dt * 10);
    if (p.moving && !p.vault && game.status === 'playing' && !paused) { r.bobT += dt * (p.running ? 11.5 : p.sneaking ? 5 : 7.5); r.bob = Math.sin(r.bobT) * (p.running ? 0.05 : 0.03); } else r.bob *= Math.max(0, 1 - dt * 8);
    r.shake = Math.max(0, r.shake - dt);
    const lift = p.vault ? Math.sin(Math.PI * Math.min(1, p.vault.t / p.vault.dur)) * 0.45 : 0;
    const dead = game.status === 'dead';
    if (dead) { r.deathT += dt; controls.pitch *= Math.max(0, 1 - dt * 6); }
    const sh = dead ? 0.1 * Math.max(0, 1.6 - r.deathT) : r.shake * 0.1;
    camera.rotation.order = 'YXZ';
    camera.rotation.set(controls.pitch + (Math.random() - 0.5) * sh, controls.yaw + (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.6);
    camera.position.set(p.x + (Math.random() - 0.5) * sh * 0.4, p.y + r.eye + r.bob + lift, p.z + (Math.random() - 0.5) * sh * 0.4);
    const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
    r.mv.update(dt, m, camera, dead); r.dyn.update(dt, camera); r.hands.update(dt); r.tw.update(paused ? 0 : dt, p);
    r.gun.update(dt, game.gun, p.moving && !paused, p.running, !dead && !p.vault);
    r.fog.update(dt, camera, p.y, controls.flashlight, new THREE.Vector3(fx, 0, fz));
    // tension: how close the Carniceiro is (drives the music and the flashlight)
    const d = Math.hypot(m.x - p.x, m.z - p.z) + Math.abs(m.y - p.y) * 3;
    const tension = game.status === 'playing' && !paused ? Math.max(0, Math.min(1, 1 - d / 30)) * (m.onCeiling ? 0.65 : 1) : 0;
    r.spot.intensity = controls.flashlight ? 34 * r.flick.step(paused ? 0 : dt, m.state === 'inLocker' ? tension * 0.6 : tension) : 0;
    // audio
    const cp = Math.cos(controls.pitch);
    audio.setListener([camera.position.x, camera.position.y, camera.position.z], [fx * cp, Math.sin(controls.pitch), fz * cp]);
    audio.setTension(tension, dt);
    if (controls.ps2) r.ps2.render(gl, scene, camera); else gl.render(scene, camera);
    if (!r.ended && ((dead && r.deathT > 2.3) || game.status === 'escaped')) { r.ended = true; onEnd(game.status === 'escaped' ? 'escaped' : 'dead'); }
  }, 1); // priority 1: this callback draws the frame (PS2 filter or plain)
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
