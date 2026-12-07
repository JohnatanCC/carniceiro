import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeTextures } from './render/textures';
import { SonhadorView, MORRENDO_SECS, type SAnim, type SonhadorLike } from './render/sonhador';
import { SP_RUN, SP_WALK, SP_SNEAK } from './sim/body';
import { SON_KINDS, SON_NAMES, type SonKind } from './sim/sonhadores';

/** Showcase page (?vitrine=denis, bianca, emy or douglas): the four dreamers side by side, an orbit camera and a button per animation. */
const ANIMS: [SAnim, string][] = [['parado', 'Parado'], ['andando', 'Andando'], ['correndo', 'Correndo'], ['agachado', 'Agachado'], ['andandoAgachado', 'Andando agachado'],
  ['saltando', 'Saltando (repete)'], ['mexendo', 'Vasculhando / curando'], ['preso', 'Preso'], ['morrendo', 'Morrendo (repete)'], ['caido', 'Caído']];
const SPEED: Partial<Record<SAnim, number>> = { andando: SP_WALK, correndo: SP_RUN, andandoAgachado: SP_SNEAK };

function Showcase({ anim, light, first, ferido, golpe }: { anim: SAnim; light: boolean; first: SonKind; ferido: boolean; golpe: number }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  // the chosen one in the middle, the others beside
  const order = useMemo(() => [first, ...SON_KINDS.filter((k) => k !== first)], [first]);
  const views = useMemo(() => order.map((k, i) => ({ v: new SonhadorView(k), m: { x: [0, -1.3, 1.3, 2.6][i], y: 0, z: 0, yaw: 0, anim: 'parado' } as SonhadorLike })), [order]);
  const spot = useRef<THREE.SpotLight>(null!), t = useRef(0);
  const floorTex = useMemo(() => { const f = tex.floor.clone(); f.repeat.set(4, 4); f.needsUpdate = true; return f; }, [tex]);
  const stage = useMemo(() => new THREE.Group(), []);
  useEffect(() => {
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.06);
    camera.position.set(1.2, 1.6, 3.6);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(0.3, 0.9, 0); orbit.update();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshLambertMaterial({ map: floorTex })); floor.rotation.x = -Math.PI / 2;
    const amb = new THREE.AmbientLight(0x404850, 0.5);
    for (const o of views) stage.add(o.v.group);
    scene.add(floor, amb, stage);
    (window as unknown as Record<string, unknown>).__vit = { views, camera };
    return () => { orbit.dispose(); scene.remove(floor, amb, stage); for (const o of views) { stage.remove(o.v.group); o.v.dispose(); } };
  }, [scene, camera, gl, views, floorTex, stage]);
  useEffect(() => () => Object.values(tex).forEach((x) => x.dispose()), [tex]);
  useEffect(() => { if (golpe) for (const o of views) o.v.golpe(); }, [golpe, views]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1); t.current += dt;
    // the death: on the knees, the fall, lying a while, up again
    const a: SAnim = anim === 'saltando' ? (t.current % 1.6 < 0.5 ? 'saltando' : 'parado') : anim === 'morrendo' ? (t.current % 4 < MORRENDO_SECS ? 'morrendo' : t.current % 4 < 3 ? 'caido' : 'parado') : anim;
    // treadmill: they walk for real (the steps follow the distance), the stage keeps them in place and the floor scrolls
    const z = (t.current * (SPEED[a] ?? 0));
    for (const o of views) { o.m.anim = a; o.m.z = z; o.m.ferido = ferido; o.v.update(dt, o.m); }
    stage.position.set(0, 0, -z); floorTex.offset.set(0, z / 3.5);
    spot.current.intensity = light ? 40 : 0;
  });
  return (
    <spotLight ref={spot} position={[2.4, 2.8, 3.5]} intensity={40} distance={26} angle={0.7} penumbra={0.85} decay={1.6} color={0xfff0d8}
      onUpdate={(l) => { l.target.position.set(0.3, 0.8, 0); l.target.updateMatrixWorld(); }} />
  );
}

export default function VitrineSonhador({ quem }: { quem: SonKind }) {
  const [anim, setAnim] = useState<SAnim>('parado');
  const [light, setLight] = useState(true), [ferido, setFerido] = useState(false), [golpe, setGolpe] = useState(0);
  const btn = (on: boolean): React.CSSProperties => ({ display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div className="app">
      <Canvas camera={{ fov: 60, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase anim={anim} light={light} first={quem} ferido={ferido} golpe={golpe} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 190, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine dos sonhadores</b>
        <div style={{ marginTop: 4, color: '#999' }}>No meio: {SON_NAMES[quem]}</div>
        <div style={{ marginTop: 6, color: '#999' }}>Animação</div>
        {ANIMS.map(([s, label]) => <button key={s} style={btn(anim === s)} onClick={() => setAnim(s)}>{label}</button>)}
        <button style={{ ...btn(ferido), marginTop: 8 }} onClick={() => setFerido(!ferido)}>Machucado (2 de vida ou menos)</button>
        <button style={btn(false)} onClick={() => setGolpe(golpe + 1)}>Golpe</button>
        <button style={{ ...btn(light), marginTop: 8 }} onClick={() => setLight(!light)}>Lanterna</button>
      </div>
    </div>
  );
}
