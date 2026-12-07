import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeTextures } from './render/textures';
import { HandsView, type HandsLike } from './render/hands';
import type { Hand, HandState } from './sim/hands';

/** Showcase page (?vitrine=mao): a floor hand and a wall hand, an orbit camera and a button per state. */
const STATES: [HandState, string][] = [['hidden', 'Escondida'], ['emerging', 'Emergindo'], ['grab', 'Agarrando'], ['retract', 'Recuando'], ['gone', 'Sumida']];

function Showcase({ state, light }: { state: HandState; light: boolean }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const fake = useMemo<HandsLike>(() => ({
    player: { x: 0.2, y: 0, z: 1.6 },
    hands: { list: [
      { level: 0, x: -0.8, z: 0.4, mount: 'floor' as const, nx: 0, nz: 1 },
      { level: 0, x: 1.0, z: -2.15, mount: 'wall' as const, nx: 0, nz: 1 },
    ].map((spot, id): Hand => ({ id, spot, state: 'hidden', t: 0, lit: 0, scratch: 0, goneFor: 0, moveAfter: false, who: null })) },
  }), []);
  const hv = useMemo(() => new HandsView(fake, tex.smoke), [fake, tex]);
  const spot = useRef<THREE.SpotLight>(null!);
  useEffect(() => {
    gl.localClippingEnabled = true;
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.095);
    camera.position.set(1.4, 1.6, 3.2);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(0, 0.7, -0.6); orbit.update();
    const floorTex = tex.floor.clone(); floorTex.repeat.set(4, 4); floorTex.needsUpdate = true;
    const wallTex = tex.wall.clone(); wallTex.repeat.set(4, 2); wallTex.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshLambertMaterial({ map: floorTex })); floor.rotation.x = -Math.PI / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.5), new THREE.MeshLambertMaterial({ map: wallTex })); wall.position.set(0, 1.75, -2.5);
    const amb = new THREE.AmbientLight(0x404850, 0.35);
    scene.add(floor, wall, amb, hv.group);
    (window as unknown as Record<string, unknown>).__vit = { hv, fake, gl, scene, camera };
    return () => { orbit.dispose(); scene.remove(floor, wall, amb, hv.group); hv.dispose(); Object.values(tex).forEach((t) => t.dispose()); };
  }, [scene, camera, gl, tex, hv]);
  useFrame((_, delta) => {
    for (const h of fake.hands.list) h.state = state;
    fake.player.x = camera.position.x; fake.player.z = camera.position.z; fake.player.y = Math.max(0, camera.position.y - 1.6);
    hv.update(Math.min(delta, 0.1));
    spot.current.intensity = light ? 34 : 0;
  });
  return (
    <spotLight ref={spot} position={[1.5, 2.2, 3]} intensity={34} distance={24} angle={0.5} penumbra={0.85} decay={1.6} color={0xfff0d8}
      onUpdate={(l) => { l.target.position.set(0, 0.6, -0.8); l.target.updateMatrixWorld(); }} />
  );
}

export default function VitrineMao() {
  const [state, setState] = useState<HandState>('emerging');
  const [light, setLight] = useState(true);
  const btn = (on: boolean): React.CSSProperties => ({ display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div className="app">
      <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase state={state} light={light} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 170, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine da Mão</b>
        <div style={{ marginTop: 6, color: '#999' }}>Estado</div>
        {STATES.map(([s, label]) => <button key={s} style={btn(state === s)} onClick={() => setState(s)}>{label}</button>)}
        <button style={{ ...btn(light), marginTop: 8 }} onClick={() => setLight(!light)}>Lanterna</button>
      </div>
    </div>
  );
}
