import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeTextures } from './render/textures';
import { TwistedView } from './render/twisted';
import { ShotgunView } from './render/shotgun';
import type { Twisted, TState, TKind } from './sim/twisted';

/** Showcase page (?vitrine=retorcido): one Retorcido, an orbit camera, a button per state, and the shotgun. */
const STATES: [TState, string][] = [['asleep', 'Dormindo'], ['waking', 'Acordando'], ['chase', 'Perseguindo'], ['recoil', 'Levou tiro'], ['dodge', 'Desviando'],
  ['windup', 'Preparando o bote'], ['lunge', 'Bote'], ['ceifar', 'Ceifada (repete)'], ['recover', 'Recuperando'], ['down', 'Nocauteado'], ['home', 'Voltando'], ['flee', 'Fugindo (Lâmina)'], ['rest', 'Descansando (Lâmina)']];
/** walking speed per state (m/s), as in the game; dodging strafes round the centre facing it */
const SPEED: Partial<Record<TState, number>> = { chase: 3.6, dodge: 2.4, home: 1.6, recoil: 2.6, flee: 5 };


function Showcase({ state, light, walk, kind }: { state: TState; light: boolean; walk: boolean; kind: TKind }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const e = useMemo<Twisted>(() => ({ id: 0, kind, x: 0, y: 0, z: 0, yaw: 0.6, hp: 40, state: 'asleep', t: 0, home: { x: 0, y: 0, z: 0 }, homeYaw: 0, path: [], repath: 0, lost: 0, dodgeFor: 0, side: 1, flip: 0, lx: 0, lz: 0, left: 0, stepAcc: 0, target: null }), [kind]);
  const tv = useMemo(() => new TwistedView([e]), [e]);
  const gun = useMemo(() => new ShotgunView(), []);
  const spot = useRef<THREE.SpotLight>(null!);
  const t = useRef(0);
  const floorTex = useMemo(() => { const f = tex.floor.clone(); f.repeat.set(4, 4); f.needsUpdate = true; return f; }, [tex]);
  useEffect(() => {
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.095);
    camera.position.set(2.2, 1.7, 2.6);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(0, 0.8, 0); orbit.update();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshLambertMaterial({ map: floorTex })); floor.rotation.x = -Math.PI / 2;
    const amb = new THREE.AmbientLight(0x404850, 0.35);
    scene.add(floor, amb, tv.group, camera); camera.add(gun.group);
    (window as unknown as Record<string, unknown>).__vit = { tv, e, gun, camera };
    return () => { orbit.dispose(); camera.remove(gun.group); scene.remove(floor, amb, tv.group, camera); tv.dispose(); gun.dispose(); Object.values(tex).forEach((x) => x.dispose()); };
  }, [scene, camera, gl, tex, tv, gun, e, floorTex]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1); t.current += dt;
    if (e.state !== state) { e.state = state; e.t = 0; } else e.t += dt;
    if (state === 'ceifar' && e.t > 1.6) e.t = 0;   // the reap again, to look at it
    const sp = walk ? SPEED[state] ?? 0 : 0;
    // treadmill: it walks for real (the gait follows the distance) but the view keeps it in the middle; the floor scrolls under it
    const dir = state === 'dodge' ? [1, 0] : state === 'recoil' ? [0, -1] : [0, 1];
    e.yaw = 0; e.x += dir[0] * sp * dt; e.z += dir[1] * sp * dt;
    tv.group.position.set(-e.x, 0, -e.z);
    floorTex.offset.set(-e.x / 2.5, e.z / 2.5);
    tv.update(dt, { x: camera.position.x + e.x, y: 0, z: camera.position.z + e.z }); // the viewer rides the treadmill too
    gun.update(dt, { loaded: 2, reserve: 10, reloading: 0, cooldown: 0 }, false, false, true);
    spot.current.intensity = light ? 34 : 0;
  });
  return (
    <spotLight ref={spot} position={[2, 2.2, 2.5]} intensity={34} distance={24} angle={0.6} penumbra={0.85} decay={1.6} color={0xfff0d8}
      onUpdate={(l) => { l.target.position.set(0, 0.5, 0); l.target.updateMatrixWorld(); }} />
  );
}

export default function VitrineRetorcido() {
  const [state, setState] = useState<TState>('chase');
  const [light, setLight] = useState(true);
  const [walk, setWalk] = useState(true);
  const [kind, setKind] = useState<TKind>('retorcido');
  const btn = (on: boolean): React.CSSProperties => ({ display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div className="app">
      <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase state={state} light={light} walk={walk} kind={kind} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 180, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine do Retorcido</b>
        <button style={{ ...btn(kind === 'lamina'), marginTop: 6 }} onClick={() => setKind(kind === 'lamina' ? 'retorcido' : 'lamina')}>Lâmina Mortal</button>
        <div style={{ marginTop: 6, color: '#999' }}>Estado</div>
        {STATES.map(([s, label]) => <button key={s} style={btn(state === s)} onClick={() => setState(s)}>{label}</button>)}
        <button style={{ ...btn(walk), marginTop: 8 }} onClick={() => setWalk(!walk)}>Andar (esteira)</button>
        <div style={{ marginTop: 6, color: '#888' }}>Troque de estado para ver as transições (acordar, cair, levantar).</div>
        <button style={btn(light)} onClick={() => setLight(!light)}>Lanterna</button>
      </div>
    </div>
  );
}
