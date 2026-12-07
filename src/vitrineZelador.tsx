import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeTextures } from './render/textures';
import { ZeladorView, type ZAnim, type ZeladorLike } from './render/zelador';
import { SP_RUN } from './sim/body';
import { ZEL_SPEED, ZEL_DRAG } from './sim/zelador';

/** Showcase page (?vitrine=zelador): O Zelador, an orbit camera and a button per animation. */
const ANIMS: [ZAnim, string][] = [['parado', 'Parado'], ['andando', 'Andando'], ['arrastando', 'Espada no chão'], ['preparando', 'Preparando o golpe'], ['investida', 'Investida'],
  ['golpe', 'Golpe (repete)'], ['pausa', 'Depois do golpe'], ['rajada', 'Rajada (repete)'], ['atordoado', 'Atordoado'], ['quebrando', 'Quebrando barricada'], ['abrindo', 'Abrindo armário'], ['matando', 'Captura']];
/** walking speed per animation (m/s), as in the game */
const SPEED: Partial<Record<ZAnim, number>> = { andando: SP_RUN * ZEL_SPEED, arrastando: SP_RUN * ZEL_DRAG, investida: SP_RUN * ZEL_SPEED * 1.5 };

function Showcase({ anim, light }: { anim: ZAnim; light: boolean }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const m = useMemo<ZeladorLike>(() => ({ x: 0, y: 0, z: 0, yaw: 0, anim: 'parado' }), []);
  const zv = useMemo(() => new ZeladorView(), []);
  const spot = useRef<THREE.SpotLight>(null!), t = useRef(0);
  const floorTex = useMemo(() => { const f = tex.floor.clone(); f.repeat.set(4, 4); f.needsUpdate = true; return f; }, [tex]);
  const stage = useMemo(() => new THREE.Group(), []);
  useEffect(() => {
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.085);
    camera.position.set(2.6, 1.8, 3.0);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(0, 1.1, 0); orbit.update();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshLambertMaterial({ map: floorTex })); floor.rotation.x = -Math.PI / 2;
    const amb = new THREE.AmbientLight(0x404850, 0.4);
    stage.add(zv.group); scene.add(floor, amb, stage);
    (window as unknown as Record<string, unknown>).__vit = { zv, m, camera };
    return () => { orbit.dispose(); scene.remove(floor, amb, stage); zv.dispose(); Object.values(tex).forEach((x) => x.dispose()); };
  }, [scene, camera, gl, tex, zv, m, floorTex, stage]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1); t.current += dt;
    // the blows play again and again: the heave, then the blow
    m.anim = anim === 'golpe' ? (t.current % 1.8 < 0.7 ? 'preparando' : t.current % 1.8 < 1.0 ? 'golpe' : 'pausa') : anim === 'rajada' ? (t.current % 2 < 0.8 ? 'arrastando' : t.current % 2 < 1.5 ? 'rajada' : 'arrastando') : anim;
    // treadmill: he walks for real (the steps follow the distance), the stage keeps him in the middle and the floor scrolls
    m.z += (SPEED[m.anim] ?? 0) * dt;
    stage.position.set(0, 0, -m.z); floorTex.offset.set(0, m.z / 3);
    zv.update(dt, m);
    spot.current.intensity = light ? 40 : 0;
  });
  return (
    <spotLight ref={spot} position={[2.4, 2.8, 3]} intensity={40} distance={26} angle={0.65} penumbra={0.85} decay={1.6} color={0xfff0d8}
      onUpdate={(l) => { l.target.position.set(0, 1, 0); l.target.updateMatrixWorld(); }} />
  );
}

export default function VitrineZelador() {
  const [anim, setAnim] = useState<ZAnim>('andando');
  const [light, setLight] = useState(true);
  const btn = (on: boolean): React.CSSProperties => ({ display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div className="app">
      <Canvas camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase anim={anim} light={light} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 180, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine do Zelador</b>
        <div style={{ marginTop: 6, color: '#999' }}>Animação</div>
        {ANIMS.map(([s, label]) => <button key={s} style={btn(anim === s)} onClick={() => setAnim(s)}>{label}</button>)}
        <button style={{ ...btn(light), marginTop: 8 }} onClick={() => setLight(!light)}>Lanterna</button>
      </div>
    </div>
  );
}
