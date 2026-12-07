import { MUSICA } from '../zelMusica';
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Session } from '../net/session';
import type { Controls } from '../controls';
import type { AudioEngine } from '../audio';
import { MAX_HP, noInput, type GameEvent, type Action } from '../sim/game';
import { SON_HP, LOCKER_FOG } from '../sim/mrules';
import { H } from '../sim/map';
import { twistedList, handList, type PowerSnap } from '../sim/match';
import type { Twisted } from '../sim/twisted';
import type { Hand } from '../sim/hands';
import { HandsView } from './hands';
import { TwistedView } from './twisted';
import { ZeladorView, zelAnim, type ZeladorLike } from './zelador';
import { WiresView } from './wires';
import { wireList, fenceList, DRAG_SENS } from '../sim/zelador';
import { makeTextures } from './textures';
import { buildWorld } from './world';
import { Dynamic, type GameLike } from './objects';
import { MonsterView } from './carniceiro';
import type { MonsterLike } from './carniceiro/choreo';
import { CameraRig } from './cameraFx';
import { ShotgunView } from './shotgun';
import { wrapAngle } from './anim';
import { nameSprite, standInColor, standInGeometry, STAND_IN_H } from './stand-in';
import { MatchMarks } from './matchMarks';
import { pesAnim, spectateTarget, aimLocker, lockerMarks, tagShown } from './matchLook';
import { MenuList } from '../menuList';
import { Nav } from '../sim/nav';
import { terrorBand, isChase, pesHidden } from '../terror';
import { SonhadorHud, PesadeloHud, ResultScreen, followSkill, type LocalSkill } from '../matchHud';

const FOG = 0x101417;
interface Props { session: Session; controls: Controls; audio: AudioEngine }
interface Other { id: string; group: THREE.Group; tag: THREE.Sprite; mv?: MonsterView; m?: MonsterLike; /** O Zelador, in place of the Carniceiro */ zv?: ZeladorView; zm?: ZeladorLike }
interface Rig {
  cam: CameraRig; others: Map<string, Other>; make: (id: string) => Other; spot: THREE.SpotLight; dyn: Dynamic; fake: GameLike;
  marks: MatchMarks; wires: WiresView; gun: ShotgunView; nav: Nav; look: { yaw: number; pitch: number }; time: number;
  /** a black veil before the eyes: the locker view darkens the world, a teleport fades out and in */
  shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; fade: number; power: PowerSnap | null;
  /** the school's enemies, drawn from the world's lists (made when the first list arrives) */
  foes: { tex: ReturnType<typeof makeTextures>; tl: Twisted[]; hl: Hand[]; tw: TwistedView | null; hv: HandsView | null; viewer: { x: number; y: number; z: number } };
}
const _dir = new THREE.Vector3();

/** The match's own things the furniture views read: the map, a breaking nightmare, and this player's search. */
function matchGameLike(session: Session): GameLike {
  return { map: session.map!, monster: { x: -99, y: -99, z: -99, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
}

function Match({ session, controls, audio, pick, skill, aim }: Props & { pick: React.MutableRefObject<number>; skill: React.MutableRefObject<LocalSkill | null>; aim: React.MutableRefObject<number> }) {
  const { scene, camera, gl } = useThree();
  const rig = useRef<Rig | null>(null);

  useEffect(() => {
    const map = session.map!, tex = makeTextures(), world = buildWorld(map, tex);
    const fake = matchGameLike(session), dyn = new Dynamic(fake, world.light, tex);
    const dreamers = session.roster.filter((x) => x.side === 'sonhador').map((x) => x.id);
    const marks = new MatchMarks(map, dreamers), gun = new ShotgunView(), wires = new WiresView();
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.095);
    const spot = new THREE.SpotLight(0xfff0d8, 34, 24, 0.5, 0.85, 1.6); spot.position.set(0.22, -0.18, 0.05); spot.target.position.set(0.02, -0.06, -1);
    const near = new THREE.PointLight(0xaab4bd, 0.35, 4.5, 2);
    const hemi = new THREE.HemisphereLight(0x8090a8, 0x201814, 0.35);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    shade.position.z = -0.1; shade.renderOrder = 5; shade.visible = false;
    camera.add(spot, spot.target, near, gun.group, shade);
    scene.add(world.group, dyn.group, marks.group, wires.group, camera, hemi);
    const geo = standInGeometry(), people = new THREE.Group(); scene.add(people);
    const others = new Map<string, Other>();
    const make = (id: string): Other => {
      const mem = session.roster.find((x) => x.id === id), group = new THREE.Group();
      const tag = nameSprite(mem?.name ?? '?', false);
      let o: Other = { id, group, tag };
      if (mem?.side === 'pesadelo' && mem.kind === 'zelador') {
        const zv = new ZeladorView();
        o = { id, group, tag, zv, zm: { x: 0, y: 0, z: 0, yaw: 0, anim: 'parado' } };
        group.add(zv.group); tag.position.y = 3;
      } else if (mem?.side === 'pesadelo') {
        const mv = new MonsterView(tex, map);
        o = { id, group, tag, mv, m: { x: 0, y: 0, z: 0, yaw: 0, state: 'wait', t: 0, chasing: false, lockerId: -1 } };
        group.add(mv.group); tag.position.y = 3;
      } else {
        group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: standInColor(dreamers.indexOf(id)) }))); tag.position.y = STAND_IN_H + 0.35;
      }
      group.add(tag); people.add(group); others.set(id, o);
      return o;
    };
    controls.yaw = session.view().me.yaw; controls.pitch = 0;
    void audio.init(); audio.resume();
    if (session.roster.some((x) => x.side === 'pesadelo' && x.kind === 'zelador')) audio.warm(MUSICA);
    rig.current = { cam: new CameraRig(), others, make, spot, dyn, fake, marks, wires, gun, nav: new Nav(map), look: { yaw: controls.yaw, pitch: 0 }, time: 0, shade, fade: 0, power: null, foes: { tex, tl: [], hl: [], tw: null, hv: null, viewer: { x: 0, y: 0, z: 0 } } };
    Object.assign(window, { __net: session, __controls: controls }); // for checking by hand in the console, like __dbg
    return () => {
      scene.remove(world.group, dyn.group, marks.group, wires.group, camera, hemi, people); wires.dispose(); controls.sens = 1; camera.remove(spot, spot.target, near, gun.group, shade); shade.geometry.dispose(); shade.material.dispose();
      for (const o of others.values()) { o.mv?.dispose(); o.zv?.dispose(); o.tag.material.map?.dispose(); o.tag.material.dispose(); o.group.traverse((x) => { if (x instanceof THREE.Mesh && x.geometry === geo) (x.material as THREE.Material).dispose(); }); }
      geo.dispose(); world.dispose(); dyn.dispose(); marks.dispose(); gun.dispose(); Object.values(tex).forEach((t) => t.dispose());
      const f = rig.current?.foes;
      if (f?.tw) { scene.remove(f.tw.group); f.tw.dispose(); }
      if (f?.hv) { scene.remove(f.hv.group); f.hv.dispose(); }
      audio.stopAllLoops(); audio.terror(null); rig.current = null;
    };
  }, [session, scene, camera, controls, audio]);

  useFrame((_, delta) => {
    const r = rig.current; if (!r || (session.phase !== 'partida' && session.phase !== 'resultado')) return;
    const dt = Math.min(delta, 0.1), playing = session.phase === 'partida';
    // what the player holds now; the session's fixed steps (driven by the clock) take it
    const input = controls.locked ? controls.read() : { ...noInput(), yaw: controls.yaw };
    const mySide = session.members.find((x) => x.id === session.myId)?.side ?? 'sonhador';
    const myKind = session.roster.find((x) => x.id === session.myId)?.kind ?? 'carniceiro', kindOf = (id: string | undefined) => session.roster.find((x) => x.id === id)?.kind ?? 'carniceiro';
    const pw = r.power, viewing = playing && mySide === 'pesadelo' && myKind !== 'zelador' && input.heal && !!pw && (pw.mode === 'livre' || pw.mode === 'armario');
    if (viewing) { camera.getWorldDirection(_dir); input.aim = aimLocker(camera.position, _dir, session.map!.lockers); }
    aim.current = viewing ? input.aim : -1;
    if (playing) session.localInput(input);
    const v = session.view(), me = v.me, mine = v.meState, myId = session.myId;
    // a skill check the host started: this screen turns the needle and sends the answer with a next input
    const fs = followSkill(skill.current, playing ? mine?.son?.skill ?? null : null, dt, input.skillPressed);
    skill.current = fs.local;
    if (fs.answer) session.answerSkill(fs.answer.id, fs.answer.ok);
    r.power = mine?.pes?.power ?? null;
    // the Zelador turns heavily with his blade down
    controls.sens = playing && mine?.pes?.wire?.down ? DRAG_SENS : 1;
    const state = new Map(v.players.map((p) => [p.id, p]));
    r.time += dt;

    // the others: a stand-in for a dreamer (gone while down or out), the Carniceiro for a nightmare
    let breaker: { x: number; y: number; z: number } | null = null, inside: PowerSnap | null = null;
    for (const [id, p] of v.others) {
      const o = r.others.get(id) ?? r.make(id), st = state.get(id);
      o.group.position.set(p.x, p.y, p.z);
      if (o.zv && o.zm) {
        Object.assign(o.zm, { x: p.x, y: p.y, z: p.z, yaw: p.yaw + Math.PI, anim: zelAnim(st?.pes, p.moving) });
        if (st?.pes?.breaking) breaker = p;
        o.zv.update(dt, o.zm);
        o.group.position.set(0, 0, 0); o.tag.position.set(p.x, p.y + 3, p.z); o.tag.visible = tagShown(st?.pes, mySide);
        // no footsteps: his breath, and the blade grinding the floor while he drags it
        const at: [number, number, number] = [p.x, p.y + 1.9, p.z];
        if (playing) { audio.loop('resp' + id, 'zelResp', at, 1); audio.moveLoop('resp' + id, at); } else audio.stopLoop('resp' + id);
        if (playing && st?.pes?.wire?.down && p.moving) { audio.loop('arr' + id, 'zelArrasto', [p.x, p.y + 0.1, p.z], 0.7); audio.moveLoop('arr' + id, [p.x, p.y + 0.1, p.z]); } else audio.stopLoop('arr' + id, 0.25);
      } else if (o.mv && o.m) {
        // the Carniceiro looks along (sin yaw, cos yaw); a body along (-sin yaw, -cos yaw)
        Object.assign(o.m, { x: p.x, y: p.y, z: p.z, yaw: p.yaw + Math.PI, state: pesAnim(st?.pes, p.moving, p.running), chasing: p.running });
        if (st?.pes?.breaking) breaker = p;
        const w = st?.pes?.power;
        if (w && (w.mode === 'armario' || w.mode === 'saindo')) inside = w;
        o.m.t += dt; o.mv.update(dt, o.m, camera);
        o.group.position.set(0, 0, 0); o.tag.position.set(p.x, p.y + 3, p.z); o.tag.visible = tagShown(st?.pes, mySide);
      } else {
        o.group.rotation.y = p.yaw;
        o.group.visible = !st?.son || (st.son.life === 'vivo' && !st.son.hide);
      }
    }
    for (const [id, o] of r.others) if (!v.others.has(id)) { o.group.removeFromParent(); o.mv?.dispose(); o.zv?.dispose(); audio.stopLoop('resp' + id); audio.stopLoop('arr' + id); r.others.delete(id); }
    // a Zelador hears himself: the breath close under the cloth, his own blade on the floor
    if (playing && myKind === 'zelador' && mine?.pes) {
      audio.loop('respEu', 'zelResp', null, 0.22);
      if (mine.pes.wire?.down && me.moving) audio.loop('arrEu', 'zelArrasto', null, 0.3); else audio.stopLoop('arrEu', 0.25);
    } else { audio.stopLoop('respEu'); audio.stopLoop('arrEu'); }
    // the furniture views: a barricade shaking under a nightmare, this player's drawer opening
    if (mine?.pes?.power && (mine.pes.power.mode === 'armario' || mine.pes.power.mode === 'saindo')) inside = mine.pes.power;
    Object.assign(r.fake.monster, breaker ? { ...breaker, state: 'breaking' } : { x: -99, y: -99, z: -99, state: 'patrol' });
    Object.assign(r.fake.monster, { lockerId: inside ? inside.locker : -1, fog: !!inside && (inside.mode === 'saindo' || inside.t >= LOCKER_FOG) });
    const act = mine?.son?.action;
    r.fake.player.action = act && act.kind === 'search' ? ({ kind: 'search', target: act.target as number, progress: act.progress } as Action) : null;

    // sounds and the furniture's events
    const pos = (e: GameEvent, up = 1): [number, number, number] | null => (e.x === undefined ? null : [e.x, (e.y ?? 0) + up, e.z ?? 0]);
    const grito = (e: GameEvent) => (e.kind === 'lamina' ? 'lamGrito' : 'retGrito');
    const nearMe = (e: GameEvent, range: number) => (e.x === undefined || Math.abs((e.y ?? me.y) - me.y) > 1.5 ? 0 : Math.max(0, 1 - Math.hypot(e.x - me.x, (e.z ?? me.z) - me.z) / range));
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const mineE = (e: GameEvent) => e.kind === myId;
    for (const e of session.takeEvents()) {
      r.dyn.onEvent(e);
      switch (e.type) {
        // the Zelador has no voice: the blade's weight in the air and a breath forced out
        case 'swing': audio.play(kindOf(e.kind) === 'zelador' ? 'zelGolpe' : 'roar1', pos(e, 1.8), 1.0, rnd(0.9, 1.1)); break;
        case 'lunge': audio.play(kindOf(e.kind) === 'zelador' ? 'zelGolpe' : 'roar2', pos(e, 1.8), 1.0, kindOf(e.kind) === 'zelador' ? rnd(0.7, 0.8) : rnd(0.9, 1.1)); break;
        case 'wire': audio.play('arame', mineE(e) ? null : pos(e, 0.2), 1.0, rnd(0.9, 1.1)); if (mineE(e)) r.cam.shake(0.25); break;
        case 'wireBurst': audio.play('zelRajada', mineE(e) ? null : pos(e, 0.3), 1.1, rnd(0.95, 1.05)); r.cam.shake(mineE(e) ? 0.3 : nearMe(e, 8) * 0.3); break;
        case 'wireDry': if (mineE(e)) audio.play('arameSeco', null, 0.8); break;
        case 'fenceDown': audio.play('arame', pos(e, 1.2), 1.2, rnd(0.6, 0.7)); audio.play('arameSobe', pos(e, 1.2), 0.9, 0.7); break;
        case 'wireUp': audio.play('arameSobe', pos(e, 0.3), 0.8, rnd(0.9, 1.15)); break;
        case 'palletHit': case 'stun': if (kindOf(e.kind) === 'zelador') audio.play('zelGolpe', pos(e, 1.8), 1.0, 0.6); else audio.play('roar1', pos(e, 1.8), 1.0); break;
        case 'hit':
          if (state.get(e.kind ?? '')?.son?.caught) audio.play('roar1', pos(e, 1.8), 1.0, rnd(0.9, 1.1));
          if (mineE(e)) { audio.play('hit', null, 1); r.cam.shake(0.7); }
          else audio.play('hit', pos(e), 0.9);
          break;
        case 'death': if (mineE(e)) { audio.play('jumpscare', null, 1.2); r.cam.shake(0.9); } else audio.play('scream2', pos(e), 1.1); break;
        case 'respawn': if (mineE(e)) audio.play('skill_good', null, 0.8); break;
        case 'palletDrop': audio.play('pallet_drop', pos(e), 1.3); r.cam.shake(nearMe(e, 8) * 0.35); break;
        case 'palletBreak': audio.play('pallet_break', pos(e), 1.3); r.cam.shake(nearMe(e, 10) * 0.45); break;
        case 'vault': audio.play('vault', mineE(e) ? null : pos(e), 0.7); break;
        case 'glass': audio.play('glass', pos(e), 0.9, rnd(0.9, 1.1)); break;
        case 'search': audio.play('search', pos(e), 0.55); break;
        case 'pickup': {
          const c = e.id !== undefined && e.x === undefined ? session.map!.containers[e.id] : null;
          audio.play(e.kind === 'key' ? 'key' : 'pickup', c ? [c.cx + 0.5, c.level * 3 + 1, c.cz + 0.5] : pos(e), 0.8);
          break;
        }
        case 'healed': if (mineE(e)) audio.play('pickup', null, 0.6); break;
        case 'keyIn': audio.play('key', pos(e), 0.9); break;
        case 'exitOpen': audio.play('exit_open', null, 1); break;
        case 'spikes': audio.play('locker_burst', null, 1.2); r.cam.shake(0.4); break;
        case 'escaped': if (mineE(e)) audio.play('exit_open', null, 0.8); break;
        case 'skillWarn': if (mineE(e)) audio.play('skill_warn', null, 0.8); break;
        case 'skillGood': if (mineE(e)) audio.play('skill_good', null, 0.7); break;
        case 'skillFail': if (mineE(e)) { audio.play('skill_fail', null, 1); r.cam.shake(0.45); } else audio.play('skill_fail', pos(e), 1); break;
        case 'shot':
          if (mineE(e)) { r.gun.onShot(); r.cam.recoil(); audio.play('shotgun', null, 1.1, rnd(0.95, 1.05)); }
          else audio.play('shotgun', pos(e), 1.1, rnd(0.95, 1.05));
          break;
        case 'reloadStart': if (mineE(e)) audio.play('gun_open', null, 0.8); break;
        case 'reloaded': if (mineE(e)) audio.play('gun_close', null, 0.9); break;
        case 'dryFire': if (mineE(e)) audio.play('dry_fire', null, 0.8); break;
        case 'handScratch': audio.play('hand_scratch', pos(e, 0.6), 0.7, rnd(0.85, 1.15)); break;
        case 'handEmerge': audio.play('hand_scratch', pos(e, 0.6), 0.9, rnd(0.6, 0.75)); break;
        case 'handGrab': if (mineE(e)) { audio.play('hand_grab', null, 1.2, rnd(0.9, 1.05)); r.cam.shake(0.7); } else audio.play('hand_grab', pos(e, 0.6), 1.0); break;
        case 'handRetract': audio.play('hand_scratch', pos(e, 0.6), 0.8, 1.6); break;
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
        case 'teleportOut': audio.play('growl', mineE(e) ? null : pos(e, 1.8), 1.0); break;
        case 'lockerShake': audio.play('locker_shake', pos(e), 0.9); break;
        case 'lockStruggle': audio.play('lock_struggle', pos(e), 1.0); break;
        case 'lockBreak': audio.play('lock_break', pos(e), 1.1); break;
        case 'lockerBurst': audio.play('locker_burst', pos(e), 1.2); r.cam.shake(nearMe(e, 8) * 0.4); break;
        case 'lockPlace': audio.play('lock_place', mineE(e) ? null : pos(e), 0.8); break;
        case 'hideIn': case 'hideOut': audio.play('locker_shake', mineE(e) ? null : pos(e), 0.35, 1.3); break;
        case 'lockerOpen': audio.play('locker_shake', pos(e), 0.7, 0.8); break;
        case 'exposed': if (mineE(e)) audio.play('skill_warn', null, 0.9, 0.6); break;
        case 'capture':
          audio.play('roar2', pos(e, 1.8), 1.2);
          if (mineE(e)) { audio.play('jumpscare', null, 1.1); r.cam.shake(0.9); }
          break;
      }
    }
    if (act?.kind === 'heal' || act?.kind === 'revive') audio.loop('heal', 'heal', null, 0.5); else audio.stopLoop('heal', 0.15);
    r.marks.update(v, mySide, r.time);
    if (v.world) r.wires.update(wireList(v.world), fenceList(v.world));
    // the school's enemies: the host's lists, eased toward each new snap (a guest gets them 20 times a second)
    const fo = r.foes;
    if (v.world) {
      const tl = twistedList(v.world), hl = handList(v.world), k = 1 - Math.exp(-dt * 14);
      if (!fo.tw && tl.length) { fo.tl = tl; fo.tw = new TwistedView(fo.tl); scene.add(fo.tw.group); }
      if (!fo.hv && hl.length) { fo.hl = hl; fo.hv = new HandsView({ hands: { list: fo.hl }, player: fo.viewer }, fo.tex.smoke); scene.add(fo.hv.group); }
      tl.forEach((n, i) => {
        const o = fo.tl[i]; if (!o) return;
        const far = Math.hypot(n.x - o.x, n.z - o.z) > 3 || Math.abs(n.y - o.y) > 1;
        const yaw = o.yaw + Math.atan2(Math.sin(n.yaw - o.yaw), Math.cos(n.yaw - o.yaw)) * (far ? 1 : k);
        Object.assign(o, { x: far ? n.x : o.x + (n.x - o.x) * k, y: far ? n.y : o.y + (n.y - o.y) * k, z: far ? n.z : o.z + (n.z - o.z) * k, yaw, state: n.state, t: n.t, hp: n.hp });
      });
      hl.forEach((n, i) => { const o = fo.hl[i]; if (o) Object.assign(o, { spot: n.spot, state: n.state, t: n.t }); });
    }
    Object.assign(fo.viewer, { x: camera.position.x, y: camera.position.y - 1.5, z: camera.position.z });
    fo.tw?.update(dt, fo.viewer); fo.hv?.update(dt);
    r.marks.lockers(viewing ? lockerMarks(session.map!.lockers, v.players, v.world, input.aim) : null, r.time);
    r.fade = r.power?.mode === 'teleporte' ? Math.min(1, r.fade + dt / 0.9) : Math.max(0, r.fade - dt / 0.5);
    r.shade.material.opacity = Math.max(viewing ? 0.6 : 0, r.fade);
    r.shade.visible = r.shade.material.opacity > 0.01;

    // the terror radius: a living dreamer hears the nearest nightmare (the chase when it runs at them in sight)
    let band: number | null = null, who: string | undefined;
    if (playing && mine?.son?.life === 'vivo') {
      let near = Infinity, chase = false, any = false;
      for (const p of v.players) if (p.pes && !pesHidden(p.pes)) {
        const o = v.others.get(p.id) ?? p, d = Math.hypot(o.x - me.x, o.z - me.z) + Math.abs(o.y - me.y) * 3;
        const seen = d <= 12 && r.nav.los({ x: me.x, y: me.y + 1.5, z: me.z }, { x: o.x, y: o.y + 1.5, z: o.z });
        any = true; if (d < near) { near = d; who = p.id; }
        if (isChase({ ...p, x: o.x, y: o.y, z: o.z }, me, seen)) chase = true;
      }
      if (any) band = terrorBand(near, chase);
    }
    audio.terror(band, band !== null && kindOf(who) === 'zelador' ? MUSICA : undefined);
    (window as unknown as Record<string, unknown>).__terror = band;

    // the camera: first person while alive; a fallen or escaped dreamer watches another (a click changes who)
    const s = mine?.son, alive = !s || s.life === 'vivo';
    const cam = camera as THREE.PerspectiveCamera;
    let fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
    if (alive) {
      const vault = me.vault ? Math.min(1, me.vault.t / me.vault.dur) : null;
      const hp = s ? (s.hp / SON_HP) * MAX_HP : MAX_HP;
      const c = r.cam.update(dt, { x: me.x, y: me.y, z: me.z, yaw: controls.yaw, pitch: controls.pitch, moving: me.moving, running: me.running, sneaking: me.sneaking, vault, held: !!s?.held, dead: false, hp, maxHp: MAX_HP, tension: 0 });
      camera.rotation.order = 'YXZ';
      camera.rotation.set(controls.pitch + c.pitch, controls.yaw + c.yaw, c.roll);
      camera.position.set(c.x, c.y, c.z);
      const w = mine?.pes?.power, lk = s?.hide ? s.hide.locker : w && (w.mode === 'armario' || w.mode === 'saindo') ? w.locker : -1;
      if (lk >= 0) { const l = session.map!.lockers[lk]; camera.position.set(l.cx + 0.5 + l.dx * 0.55, l.level * H + 1.55, l.cz + 0.5 + l.dz * 0.55); }
      if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    } else {
      const id = spectateTarget(v.players, myId, pick.current), t = id ? v.others.get(id) : null;
      if (t) {
        const bx = -Math.sin(t.yaw), bz = -Math.cos(t.yaw);
        camera.position.set(t.x - bx * 2.6, t.y + 2.1, t.z - bz * 2.6); camera.lookAt(t.x, t.y + 1.2, t.z);
        fx = bx; fz = bz;
      } else {
        const at = s?.corpse ?? me;
        camera.position.set(at.x, at.y + 4, at.z + 0.01); camera.lookAt(at.x, at.y, at.z);
      }
      if (Math.abs(cam.fov - 72) > 0.01) { cam.fov = 72; cam.updateProjectionMatrix(); }
    }
    // the shotgun, in a dreamer's hands while alive
    const turn = { yaw: dt > 0 ? wrapAngle(controls.yaw - r.look.yaw) / dt : 0, pitch: dt > 0 ? (controls.pitch - r.look.pitch) / dt : 0 };
    r.look.yaw = controls.yaw; r.look.pitch = controls.pitch;
    if (s) r.gun.update(dt, { loaded: s.loaded, reserve: s.reserve, reloading: s.reloading, cooldown: 0 }, me.moving, me.running, alive && !me.vault && playing && !s.hide && !s.caught, turn);
    else r.gun.update(dt, { loaded: 0, reserve: 0, reloading: 0, cooldown: 0 }, false, false, false);
    r.spot.intensity = controls.flashlight && alive ? 34 : 0;
    r.dyn.update(dt, camera);
    const cp = Math.cos(controls.pitch);
    audio.setListener([camera.position.x, camera.position.y, camera.position.z], [fx * cp, Math.sin(controls.pitch), fz * cp]);
    gl.render(scene, camera);
  }, 1);
  return null;
}

/** The match on screen: first person on this player's (predicted) body, the others where the host says they are. */
export function MatchScene({ session, controls, audio, onLeave }: Props & { onLeave: () => void }) {
  const [locked, setLocked] = useState(controls.locked);
  const pick = useRef(0), skill = useRef<LocalSkill | null>(null), aim = useRef(-1);
  useEffect(() => { const id = setInterval(() => setLocked(controls.locked), 150); return () => clearInterval(id); }, [controls]);
  // the tab losing focus with a key down must not leave this player walking for everyone
  useEffect(() => {
    const stop = () => { if (document.hidden || !document.hasFocus()) session.release(); };
    window.addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
    return () => { window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, [session]);
  // a spectator's click watches the next living dreamer
  useEffect(() => {
    const next = (e: MouseEvent) => { if (e.button === 0 && controls.locked && session.view().meState?.son && session.view().meState?.son?.life !== 'vivo') pick.current++; };
    window.addEventListener('mousedown', next);
    return () => window.removeEventListener('mousedown', next);
  }, [session, controls]);
  useEffect(() => { controls.requestLock(); return () => { if (!controls.noLock) document.exitPointerLock?.(); controls.locked = false; controls.keys.clear(); }; }, [controls]);
  const me = session.members.find((m) => m.id === session.myId);
  return (
    <>
      <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Match session={session} controls={controls} audio={audio} pick={pick} skill={skill} aim={aim} />
      </Canvas>
      {session.phase === 'resultado' ? <ResultScreen session={session} />
        : locked ? (me?.side === 'pesadelo' ? <PesadeloHud session={session} aim={aim} /> : <SonhadorHud session={session} skill={skill} />)
        : (
        <div className="ps2-screen dim">
          <header className="ps2-title small"><h1>PARTIDA</h1><p>{me?.side === 'pesadelo' ? 'Você é um pesadelo.' : 'Você é um sonhador.'} Os outros continuam andando.</p></header>
          <MenuList items={[{ label: 'JOGAR', act: () => controls.requestLock() }, { label: 'SAIR DA PARTIDA', act: onLeave }]} />
        </div>
      )}
    </>
  );
}
