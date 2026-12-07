import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Session } from '../net/session';
import type { Controls } from '../controls';
import { MAX_HP, noInput } from '../sim/game';
import { makeTextures } from './textures';
import { buildWorld } from './world';
import { Dynamic, type GameLike } from './objects';
import { MonsterView } from './carniceiro';
import type { MonsterLike } from './carniceiro/choreo';
import { CameraRig } from './cameraFx';
import { nameSprite, standInColor, standInGeometry, STAND_IN_H } from './stand-in';
import { MenuList } from '../menuList';

const FOG = 0x101417;
interface Props { session: Session; controls: Controls }
interface Other { id: string; group: THREE.Group; tag: THREE.Sprite; mv?: MonsterView; m?: MonsterLike }

function Match({ session, controls }: Props) {
  const { scene, camera, gl } = useThree();
  const rig = useRef<{ cam: CameraRig; others: Map<string, Other>; make: (id: string) => Other; spot: THREE.SpotLight; dyn: Dynamic } | null>(null);

  useEffect(() => {
    const map = session.map!, tex = makeTextures(), world = buildWorld(map, tex);
    const fake = { map, monster: { x: -99, y: -99, z: -99, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
    const dyn = new Dynamic(fake, world.light, tex);
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.095);
    const spot = new THREE.SpotLight(0xfff0d8, 34, 24, 0.5, 0.85, 1.6); spot.position.set(0.22, -0.18, 0.05); spot.target.position.set(0.02, -0.06, -1);
    const near = new THREE.PointLight(0xaab4bd, 0.35, 4.5, 2);
    const hemi = new THREE.HemisphereLight(0x8090a8, 0x201814, 0.35);
    camera.add(spot, spot.target, near);
    scene.add(world.group, dyn.group, camera, hemi);
    const geo = standInGeometry(), people = new THREE.Group(); scene.add(people);
    const others = new Map<string, Other>();
    const make = (id: string): Other => {
      const mem = session.members.find((x) => x.id === id), group = new THREE.Group();
      const tag = nameSprite(mem?.name ?? '?', false);
      let o: Other = { id, group, tag };
      if (mem?.side === 'pesadelo') {
        const mv = new MonsterView(tex, map);
        o = { id, group, tag, mv, m: { x: 0, y: 0, z: 0, yaw: 0, state: 'wait', t: 0, chasing: false, lockerId: -1 } };
        group.add(mv.group); tag.position.y = 3;
      } else {
        const place = session.members.filter((x) => x.side === 'sonhador').findIndex((x) => x.id === id);
        group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: standInColor(place) }))); tag.position.y = STAND_IN_H + 0.35;
      }
      group.add(tag); people.add(group); others.set(id, o);
      return o;
    };
    controls.yaw = session.view().me.yaw; controls.pitch = 0;
    rig.current = { cam: new CameraRig(), others, make, spot, dyn };
    (window as unknown as Record<string, unknown>).__net = session; // for checking by hand in the console, like __dbg
    return () => {
      scene.remove(world.group, dyn.group, camera, hemi, people); camera.remove(spot, spot.target, near);
      for (const o of others.values()) { o.mv?.dispose(); o.tag.material.map?.dispose(); o.tag.material.dispose(); o.group.traverse((x) => { if (x instanceof THREE.Mesh && x.geometry === geo) (x.material as THREE.Material).dispose(); }); }
      geo.dispose(); world.dispose(); dyn.dispose(); Object.values(tex).forEach((t) => t.dispose()); rig.current = null;
    };
  }, [session, scene, camera, controls]);

  useFrame((_, delta) => {
    const r = rig.current; if (!r || session.phase !== 'partida') return;
    const dt = Math.min(delta, 0.1);
    // what the player holds now; the session's fixed steps (driven by the clock) take it
    session.localInput(controls.locked ? controls.read() : { ...noInput(), yaw: controls.yaw });
    const v = session.view(), me = v.me;
    // the others: a stand-in for a dreamer, the Carniceiro for a nightmare
    for (const [id, p] of v.others) {
      const o = r.others.get(id) ?? r.make(id);
      o.group.position.set(p.x, p.y, p.z);
      if (o.mv && o.m) {
        // the Carniceiro looks along (sin yaw, cos yaw); a body along (-sin yaw, -cos yaw)
        Object.assign(o.m, { x: p.x, y: p.y, z: p.z, yaw: p.yaw + Math.PI, state: p.moving ? 'patrol' : 'wait', chasing: p.running });
        o.m.t += dt; o.mv.update(dt, o.m, camera);
        o.group.position.set(0, 0, 0); o.tag.position.set(p.x, p.y + 3, p.z);
      } else o.group.rotation.y = p.yaw;
    }
    for (const [id, o] of r.others) if (!v.others.has(id)) { o.group.removeFromParent(); o.mv?.dispose(); r.others.delete(id); }
    const vault = me.vault ? Math.min(1, me.vault.t / me.vault.dur) : null;
    const c = r.cam.update(dt, { x: me.x, y: me.y, z: me.z, yaw: controls.yaw, pitch: controls.pitch, moving: me.moving, running: me.running, sneaking: me.sneaking, vault, held: false, dead: false, hp: MAX_HP, maxHp: MAX_HP, tension: 0 });
    camera.rotation.order = 'YXZ';
    camera.rotation.set(controls.pitch + c.pitch, controls.yaw + c.yaw, c.roll);
    camera.position.set(c.x, c.y, c.z);
    const cam = camera as THREE.PerspectiveCamera;
    if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    r.spot.intensity = controls.flashlight ? 34 : 0;
    r.dyn.update(dt, camera);
    gl.render(scene, camera);
  }, 1);
  return null;
}

/** The match on screen: first person on this player's (predicted) body, the others where the host says they are. */
export function MatchScene({ session, controls, onLeave }: Props & { onLeave: () => void }) {
  const [locked, setLocked] = useState(controls.locked);
  useEffect(() => { const id = setInterval(() => setLocked(controls.locked), 150); return () => clearInterval(id); }, [controls]);
  // the tab losing focus with a key down must not leave this player walking for everyone
  useEffect(() => {
    const stop = () => { if (document.hidden || !document.hasFocus()) session.release(); };
    window.addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
    return () => { window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, [session]);
  useEffect(() => { controls.requestLock(); return () => { if (!controls.noLock) document.exitPointerLock?.(); controls.locked = false; controls.keys.clear(); }; }, [controls]);
  const me = session.members.find((m) => m.id === session.myId);
  return (
    <>
      <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Match session={session} controls={controls} />
      </Canvas>
      {locked ? (
        <div className="hud"><div className="cross" /><div className="mp-tag">{me?.side === 'pesadelo' ? 'PESADELO' : 'SONHADOR'} · {me?.name}</div></div>
      ) : (
        <div className="ps2-screen dim">
          <header className="ps2-title small"><h1>PARTIDA</h1><p>{me?.side === 'pesadelo' ? 'Você é um pesadelo.' : 'Você é um sonhador.'} Os outros continuam andando.</p></header>
          <MenuList items={[{ label: 'JOGAR', act: () => controls.requestLock() }, { label: 'SAIR DA PARTIDA', act: onLeave }]} />
        </div>
      )}
    </>
  );
}
