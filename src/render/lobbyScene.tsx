import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMap, type GameMap } from '../sim/map';
import type { Member } from '../net/room';
import { makeTextures, type Textures } from './textures';
import { buildWorld } from './world';
import { MonsterView } from './carniceiro';
import type { MonsterLike } from './carniceiro/choreo';
import { nameSprite } from './stand-in';
import { SonhadorView } from './sonhador';
import { sonDe } from '../sim/sonhadores';
import { ScreenPass } from './ps2';
import { FogView } from './fogView';
import type { FxValues } from './screenFx';

/** the school the lobby stands in (the match itself uses its own seed) */
const LOBBY_SEED = 1;
const FOG = 0x0d1013;
const GAP = 1.2, FACE_OFF = 5, WALL_OFF = 0.9;

/** Where everyone stands: dreamers in a row along the yard's north wall facing south, nightmares 5 m south facing north. */
export function lobbyPlaces(map: GameMap, members: Member[]) {
  const y = map.zones.find((z) => z.kind === 'yard');
  const cx = y ? (y.x0 + y.x1 + 1) / 2 : map.spawn.x, z0 = y ? y.z0 + WALL_OFF : map.spawn.z;
  const row = (list: Member[], z: number, yaw: number, gap: number) => list.map((m, k) => ({ m, x: cx + (k - (list.length - 1) / 2) * gap, z, yaw, place: k }));
  return {
    // a dreamer looks along (-sin yaw, -cos yaw): yaw π is south; the Carniceiro looks along (sin yaw, cos yaw): yaw π is north
    dreamers: row(members.filter((m) => m.side === 'sonhador'), z0, Math.PI, GAP),
    nightmares: row(members.filter((m) => m.side === 'pesadelo'), z0 + FACE_OFF, Math.PI, GAP * 2.2),
    centre: { x: cx, z: z0 },
  };
}

interface Props { members: Member[]; myId: string; /** the PS2 filter, as in the menu and the match */ ps2?: boolean }
/** the yard's screen: a little fringing and dark edges, nothing that hurts */
const CALMO: FxValues = { blood: 0, aberration: 0.0012, vignette: 0.3, desat: 0, warp: 0, dark: 0, beat: 0 };
const _fwd = new THREE.Vector3();

function Lobby({ members, myId, ps2 = true }: Props) {
  const { scene, camera, gl } = useThree();
  const base = useMemo(() => {
    const map = buildMap(LOBBY_SEED), tex: Textures = makeTextures(), world = buildWorld(map, tex);
    return { map, tex, world, fog: new FogView(map, world.light, tex), screen: new ScreenPass() };
  }, []);
  const figs = useRef<{ group: THREE.Group; views: { mv: MonsterView; m: MonsterLike }[]; sons: { sv: SonhadorView; x: number; z: number; yaw: number }[] } | null>(null);
  const t = useRef(0);

  useEffect(() => {
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.065);
    const hemi = new THREE.HemisphereLight(0x8090a8, 0x201814, 1.1);
    scene.add(base.world.group, hemi, base.fog.group);
    return () => { scene.remove(base.world.group, hemi, base.fog.group); base.screen.dispose(); base.world.dispose(); Object.values(base.tex).forEach((x) => x.dispose()); };
  }, [scene, base]);

  // the figures, rebuilt whenever the room changes
  useEffect(() => {
    const group = new THREE.Group(), views: { mv: MonsterView; m: MonsterLike }[] = [], sons: { sv: SonhadorView; x: number; z: number; yaw: number }[] = [];
    const { dreamers, nightmares } = lobbyPlaces(base.map, members);
    for (const d of dreamers) {
      // who they are (their model): chosen in the room, or by their seat
      const sv = new SonhadorView(sonDe(members, d.m.id)); scene.add(sv.group); sons.push({ sv, x: d.x, z: d.z, yaw: d.yaw + Math.PI });
      const tag = nameSprite(d.m.name, d.m.ready); tag.position.set(d.x, 2.15, d.z); group.add(tag);
      const lamp = new THREE.PointLight(0xffe2b8, 2.2, 3.5, 2); lamp.position.set(d.x, 2.6, d.z + 0.8); group.add(lamp);
    }
    for (const n of nightmares) {
      const mv = new MonsterView(base.tex, base.map), m: MonsterLike = { x: n.x, y: 0, z: n.z, yaw: n.yaw, state: 'wait', t: 0, chasing: false, lockerId: -1 };
      group.add(mv.group); views.push({ mv, m });
      const lamp = new THREE.PointLight(0xd8c0a8, 3, 5.5, 2); lamp.position.set(n.x, 3.2, n.z - 1.4); group.add(lamp);
      const tag = nameSprite(n.m.name, n.m.ready); tag.position.set(n.x, 3.1, n.z); group.add(tag);
    }
    scene.add(group); figs.current = { group, views, sons };
    return () => {
      scene.remove(group);
      group.traverse((o) => { if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); } });
      views.forEach((v) => v.mv.dispose()); sons.forEach((s) => { scene.remove(s.sv.group); s.sv.dispose(); }); figs.current = null;
    };
  }, [members, base, scene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1); t.current += dt;
    const { dreamers, nightmares, centre } = lobbyPlaces(base.map, members);
    const me = members.find((x) => x.id === myId), mine = nightmares.find((n) => n.m.id === myId);
    if (me?.side === 'pesadelo' && mine) {
      // over the shoulder of my own body, facing the row
      camera.position.set(mine.x + 1.2, 3.1, mine.z + 3.2);
      camera.lookAt(centre.x, 1.3, centre.z);
    } else {
      // off to the side, halfway between the row and the nightmares: the whole row in view, the nightmares facing it
      const w = Math.max(dreamers.length * GAP, nightmares.length * GAP * 2.2, GAP);
      camera.position.set(centre.x + w / 2 + 7 + Math.sin(t.current * 0.2) * 0.1, 2.1, centre.z + FACE_OFF * 0.5);
      // aimed south of the middle, so the scene sits right of the panels on the left
      camera.lookAt(centre.x, 1.2, centre.z + FACE_OFF * 0.5 + 1);
    }
    for (const v of figs.current?.views ?? []) { v.m.t += dt; v.mv.update(dt, v.m, camera); }
    for (const s of figs.current?.sons ?? []) s.sv.update(dt, { x: s.x, y: 0, z: s.z, yaw: s.yaw, anim: 'parado' });
    camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
    base.fog.update(dt, camera, 0, false, _fwd);
    base.screen.render(gl, scene, camera, ps2, CALMO, t.current);
  }, 1);
  return null;
}

/** The yard behind the room screen: the dreamers in their row, the nightmares facing them. */
export function LobbyCanvas(props: Props) {
  return (
    <Canvas className="menu-bg" camera={{ fov: 55, near: 0.08, far: 60 }} dpr={[1, 1.5]} gl={{ antialias: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.2; }}>
      <Lobby {...props} />
    </Canvas>
  );
}
