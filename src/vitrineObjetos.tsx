import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { W, FLOOR, SOLID, idx, type Locker, type Container, type Pallet } from './sim/map';
import { makeTextures } from './render/textures';
import { Dynamic, type GameLike } from './render/objects';

/** Showcase page (?vitrine=objetos): one barricade, one Carniceiro locker and the two search containers, with buttons for every event. */

function fakeGame(): GameLike {
  const n = W * W, cells = [new Uint8Array(n).fill(SOLID), new Uint8Array(n).fill(SOLID)];
  for (let x = 2; x <= 10; x++) for (let z = 3; z <= 9; z++) cells[0][idx(x, z)] = FLOOR;
  const lockers: Locker[] = [{ id: 0, level: 0, cx: 3, cz: 3, dx: 0, dz: 1, locked: false, lockUsed: false }];
  const pallets: Pallet[] = [{ id: 0, level: 0, cells: [[5, 6], [6, 6]], alongX: true, state: 'up' }];
  const containers: Container[] = [
    { id: 0, level: 0, cx: 8, cz: 3, kind: 'gaveta', loot: null, searched: false, zone: 0 },
    { id: 1, level: 0, cx: 9, cz: 3, kind: 'armario', loot: null, searched: false, zone: 0 },
  ];
  return {
    map: { cells, block: [new Uint8Array(n), new Uint8Array(n)], zoneOf: [new Int16Array(n), new Int16Array(n)], lockers, containers, pallets, zones: [], props: [] },
    monster: { x: 20, y: 0, z: 20, state: 'patrol', fog: false, lockerId: -1 },
    player: { action: null },
  } as unknown as GameLike;
}

interface Stats { fps: number; objects: number; total: number }
type Bus = { act: (what: string) => void };

function Showcase({ bus, onStats }: { bus: Bus; onStats: (s: Stats) => void }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const g = useMemo(() => fakeGame(), []);
  const dyn = useMemo(() => new Dynamic(g, () => [0.38, 0.35, 0.31], tex), [g, tex]);
  const searching = useRef<number | null>(null);
  const acc = useRef({ t: 0, n: 0 });

  useEffect(() => {
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.06);
    camera.position.set(6.5, 2.6, 11.5);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(6, 0.9, 5); orbit.update();
    const floorTex = tex.floor.clone(); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(4.5, 3.5); floorTex.needsUpdate = true;
    const wallTex = tex.wall.clone(); wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping; wallTex.repeat.set(4.5, 1.75); wallTex.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshLambertMaterial({ map: floorTex }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(6.5, 0, 6.5);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.5), new THREE.MeshLambertMaterial({ map: wallTex }));
    wall.position.set(6.5, 1.75, 3);
    const side = wall.clone(); side.rotation.y = Math.PI / 2; side.position.set(2, 1.75, 6.5);
    const amb = new THREE.AmbientLight(0x404850, 0.5);
    const spot = new THREE.SpotLight(0xfff0d8, 30, 24, 0.7, 0.85, 1.6); spot.position.set(6.5, 3.2, 10); spot.target.position.set(6, 0.8, 4.5);
    scene.add(floor, wall, side, amb, spot, spot.target, dyn.group);
    const p = g.map.pallets[0], l = g.map.lockers[0], mo = g.monster as { x: number; z: number; state: string; fog: boolean; lockerId: number };
    bus.act = (what) => {
      switch (what) {
        case 'drop': if (p.state === 'up') { p.state = 'down'; dyn.onEvent({ type: 'palletDrop', id: 0 }); } break;
        case 'breaking': Object.assign(mo, { x: 6, z: 7.2, state: mo.state === 'breaking' ? 'patrol' : 'breaking' }); break;
        case 'break': if (p.state === 'down') { p.state = 'broken'; mo.state = 'patrol'; dyn.onEvent({ type: 'palletBreak', id: 0 }); } break;
        case 'reset': p.state = 'up'; mo.state = 'patrol'; break;
        case 'shake': dyn.onEvent({ type: 'lockerShake', id: 0 }); break;
        case 'lock': l.locked = !l.locked; break;
        case 'struggle': dyn.onEvent({ type: 'lockStruggle', id: 0 }); break;
        case 'burst': if (l.locked) { l.locked = false; dyn.onEvent({ type: 'lockBreak', id: 0 }); } dyn.onEvent({ type: 'lockerBurst', id: 0 }); break;
        case 'fog': mo.fog = !mo.fog; mo.lockerId = 0; break;
        case 'search0': case 'search1': searching.current = what === 'search0' ? 0 : 1; g.player.action = { kind: 'search', progress: 0, target: searching.current }; break;
        case 'cancel': searching.current = null; g.player.action = null; break;
        case 'searched': for (const c of g.map.containers) c.searched = !c.searched; break;
      }
    };
    (window as unknown as Record<string, unknown>).__vitObj = { dyn, g, gl, scene, camera, bus };
    return () => {
      orbit.dispose(); scene.remove(floor, wall, side, amb, spot, spot.target, dyn.group); dyn.dispose();
      for (const m of [floor, wall]) { m.geometry.dispose(); (m.material as THREE.MeshLambertMaterial).dispose(); }
      floorTex.dispose(); wallTex.dispose(); Object.values(tex).forEach((t) => t.dispose());
    };
  }, [scene, camera, gl, tex, dyn, g, bus]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1), a = g.player.action;
    if (a && searching.current !== null) { a.progress = Math.min(1, a.progress + dt / 3); if (a.progress >= 1) { g.map.containers[a.target].searched = true; g.player.action = null; searching.current = null; } }
    dyn.update(dt, camera);
    const s = acc.current; s.t += delta; s.n++;
    if (s.t > 0.5) { onStats({ fps: Math.round(s.n / s.t), objects: dyn.drawCalls(), total: gl.info.render.calls }); s.t = 0; s.n = 0; }
  });
  return null;
}

const GROUPS: [string, [string, string][]][] = [
  ['Barricada', [['drop', 'Derrubar'], ['breaking', 'Carniceiro quebrando'], ['break', 'Quebrar'], ['reset', 'Reiniciar']]],
  ['Armário', [['shake', 'Tremer'], ['lock', 'Trancar / destrancar'], ['struggle', 'Lutar com a tranca'], ['burst', 'Estourar'], ['fog', 'Névoa liga / desliga']]],
  ['Busca', [['search0', 'Procurar na gaveta'], ['search1', 'Procurar no armário'], ['cancel', 'Cancelar'], ['searched', 'Marcar procurado']]],
];

export default function VitrineObjetos() {
  const [stats, setStats] = useState<Stats>({ fps: 0, objects: 0, total: 0 });
  const bus = useMemo<Bus>(() => ({ act: () => {} }), []);
  const btn: React.CSSProperties = { display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 };
  return (
    <div className="app">
      <Canvas camera={{ fov: 60, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase bus={bus} onStats={setStats} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 190, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine dos objetos</b>
        <div style={{ margin: '6px 0' }}>{stats.fps} FPS · objetos: {stats.objects} draw calls · total: {stats.total}</div>
        {GROUPS.map(([title, items]) => (
          <div key={title}>
            <div style={{ marginTop: 6, color: '#999' }}>{title}</div>
            {items.map(([k, label]) => <button key={k} style={btn} onClick={() => bus.act(k)}>{label}</button>)}
          </div>
        ))}
      </div>
    </div>
  );
}
