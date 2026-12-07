import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MState } from './sim/monster';
import { makeTextures } from './render/textures';
import { MonsterView, type MonsterLike } from './render/carniceiro';
import { CameraRig } from './render/cameraFx';
import { MORTE_SECS } from './render/carniceiro/morte';

/** Showcase page (?vitrine): only the Carniceiro, an orbit camera and buttons for every state and event. */
const STATES: [MState, string][] = [
  ['patrol', 'Patrulha'], ['wait', 'Parado'], ['investigate', 'Investigando'], ['search', 'Procurando'], ['chase', 'Perseguição'],
  ['windup', 'Bote'], ['recover', 'Recuperando'], ['stunned', 'Atordoado'], ['breaking', 'Quebrando barricada'],
  ['toLocker', 'Indo ao armário'], ['inLocker', 'No armário'], ['exitLocker', 'Saindo do armário'], ['ceiling', 'Teto'], ['dropping', 'Caindo do teto'],
];
const EVENTS: [string, string][] = [['chaseStart', 'Grito: perseguição'], ['lockStruggle', 'Luta com a tranca'], ['lockerBurst', 'Sai do armário'], ['ceilingDrop', 'Grito: queda'], ['death', 'Morte (6 s)']];
const LOCKER = { id: 0, level: 0, cx: -1, cz: -2, dx: 0, dz: 1, locked: false, lockUsed: false };

interface Opts { state: MState; chasing: boolean; gaze: boolean; light: boolean; dying: boolean; circle: boolean; maos: boolean }
/** "andar em círculo": radius (m) and speeds (m/s) calm and chasing, to watch the tail and the crawl */
const RING = 1.6, WALK = 1.3, RUN = 3.2;
interface Stats { fps: number; monster: number; total: number }
type Bus = { fire: (type: string) => void };

function Showcase({ opts, bus, onStats }: { opts: Opts; bus: Bus; onStats: (s: Stats) => void }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const mv = useMemo(() => new MonsterView(tex, { lockers: [LOCKER] }), [tex]);
  const spot = useRef<THREE.SpotLight>(null!);
  const fake = useRef<MonsterLike>({ x: -0.5, y: 0, z: -0.5, yaw: 0, state: 'patrol', t: 0, chasing: false, lockerId: 0 });
  const still = useMemo(() => { const c = new THREE.PerspectiveCamera(); c.position.set(0, 1.6, -6); c.updateMatrixWorld(); return c; }, []);
  const acc = useRef({ t: 0, n: 0 }), ring = useRef(0), clock = useMemo(() => ({ scale: 1 }), []);
  /** "Morte (6 s)": the showcase camera is held like the dreamer's, 1.6 m in front of him */
  const kill = useRef<{ cam: CameraRig; x: number; z: number; yaw: number } | null>(null), face = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    scene.background = new THREE.Color(0x101417); scene.fog = new THREE.FogExp2(0x101417, 0.095);
    camera.position.set(1.6, 1.7, 3.2);
    const orbit = new OrbitControls(camera, gl.domElement); orbit.target.set(-0.5, 1.1, -0.5); orbit.update();
    const floorTex = tex.floor.clone(); floorTex.repeat.set(4, 4); floorTex.needsUpdate = true;
    const wallTex = tex.wall.clone(); wallTex.repeat.set(4, 2); wallTex.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshLambertMaterial({ map: floorTex }));
    floor.rotation.x = -Math.PI / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.5), new THREE.MeshLambertMaterial({ map: wallTex }));
    wall.position.set(0, 1.75, -2.5);
    const locker = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.6), new THREE.MeshStandardMaterial({ map: tex.metal, color: 0x55606a, roughness: 0.6 }));
    locker.position.set(LOCKER.cx + 0.5, 1, LOCKER.cz + 0.5);
    const amb = new THREE.AmbientLight(0x404850, 0.35);
    scene.add(floor, wall, locker, amb, mv.group);
    bus.fire = (type) => mv.onEvent({ type, id: 0 });
    (window as unknown as Record<string, unknown>).__vit = { mv, gl, scene, camera, fake, clock };   // clock.scale: 0 freezes, to look at one instant
    return () => { orbit.dispose(); scene.remove(floor, wall, locker, amb, mv.group); mv.dispose(); };
  }, [scene, camera, gl, tex, mv, bus, fake, clock]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1) * clock.scale, m = fake.current;
    if (m.state !== opts.state) { m.state = opts.state; m.t = 0; }
    m.t += dt; m.chasing = opts.chasing;
    if (opts.circle) {
      const a = (ring.current += dt * (opts.chasing || opts.state === 'chase' ? RUN : WALK) / RING);
      m.x = -0.5 + Math.sin(a) * RING; m.z = -0.5 + Math.cos(a) * RING; m.yaw = a + Math.PI / 2;
    }
    mv.maosMorte = opts.maos;
    if (opts.dying) {
      if (!kill.current) kill.current = { cam: new CameraRig(), x: m.x + Math.sin(m.yaw) * 1.6, z: m.z + Math.cos(m.yaw) * 1.6, yaw: m.yaw };
      const k = kill.current, t = Math.min(mv.deathT, MORTE_SECS);
      k.cam.kill(t, mv.rig.bonePos('cabeca_topo', face));
      for (const _ of mv.golpesAgora) k.cam.jolt();
      const c = k.cam.update(mv.deathT < MORTE_SECS ? dt : 0, { x: k.x, y: m.y, z: k.z, yaw: k.yaw, pitch: 0, moving: false, running: false, sneaking: false, vault: null, held: false, dead: true, hp: 0, maxHp: 4, tension: 1 });
      camera.rotation.order = 'YXZ'; camera.rotation.set(c.pitch, k.yaw + c.yaw, c.roll); camera.position.set(c.x, c.y, c.z); camera.updateMatrixWorld();
      spot.current.position.set(c.x, c.y - 0.15, c.z); spot.current.target.position.copy(face); spot.current.target.updateMatrixWorld();   // the dreamer's flashlight
    } else kill.current = null;
    mv.update(opts.dying && mv.deathT >= MORTE_SECS ? 0 : dt, m, opts.gaze || opts.dying ? camera : still, opts.dying);
    spot.current.intensity = opts.light ? 34 : 0;
    const a = acc.current; a.t += delta; a.n++;
    if (a.t > 0.5) { onStats({ fps: Math.round(a.n / a.t), monster: mv.drawCalls(), total: gl.info.render.calls }); a.t = 0; a.n = 0; }
  });
  return (
    <spotLight ref={spot} position={[1.5, 2.2, 3]} intensity={34} distance={24} angle={0.5} penumbra={0.85} decay={1.6} color={0xfff0d8}
      onUpdate={(l) => { l.target.position.set(-0.5, 1.1, -0.5); l.target.updateMatrixWorld(); }} />
  );
}

export default function Vitrine() {
  const [opts, setOpts] = useState<Opts>({ state: 'patrol', chasing: false, gaze: true, light: true, dying: false, circle: false, maos: false });
  const [stats, setStats] = useState<Stats>({ fps: 0, monster: 0, total: 0 });
  const [gen, setGen] = useState(0);
  const bus = useMemo<Bus>(() => ({ fire: () => {} }), []);
  const set = (p: Partial<Opts>) => setOpts((o) => ({ ...o, ...p }));
  const btn = (on: boolean): React.CSSProperties => ({ display: 'block', width: '100%', margin: '2px 0', padding: '4px 8px', textAlign: 'left', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div className="app">
      <Canvas key={gen} camera={{ fov: 72, near: 0.08, far: 70 }} dpr={[1, 1.5]} gl={{ antialias: true }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
        <Showcase opts={opts} bus={bus} onStats={setStats} />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, top: 10, width: 190, fontFamily: 'system-ui, sans-serif', color: '#ccc', fontSize: 12, background: 'rgba(0,0,0,0.6)', padding: 8 }}>
        <b>Vitrine do Carniceiro</b>
        <div style={{ margin: '6px 0' }}>{stats.fps} FPS · monstro: {stats.monster} draw calls · total: {stats.total}</div>
        <div style={{ marginTop: 6, color: '#999' }}>Estado</div>
        {STATES.map(([s, label]) => <button key={s} style={btn(opts.state === s)} onClick={() => set({ state: s })}>{label}</button>)}
        <div style={{ marginTop: 6, color: '#999' }}>Eventos</div>
        {EVENTS.map(([e, label]) => <button key={e} style={btn(false)} onClick={() => { if (e === 'death') set({ dying: true }); bus.fire(e); }}>{label}</button>)}
        <div style={{ marginTop: 6, color: '#999' }}>Opções</div>
        <button style={btn(opts.chasing)} onClick={() => set({ chasing: !opts.chasing })}>Perseguindo</button>
        <button style={btn(opts.circle)} onClick={() => set({ circle: !opts.circle })}>Andar em círculo</button>
        <button style={btn(opts.maos)} onClick={() => set({ maos: !opts.maos })}>Mãos da morte</button>
        <button style={btn(opts.gaze)} onClick={() => set({ gaze: !opts.gaze })}>Olhar para a câmera</button>
        <button style={btn(opts.light)} onClick={() => set({ light: !opts.light })}>Lanterna</button>
        <button style={btn(false)} onClick={() => { set({ dying: false, state: 'patrol' }); setGen((g) => g + 1); }}>Reiniciar</button>
        <button style={btn(false)} onClick={() => setGen((g) => g + 1)}>Recarregar modelo</button>
      </div>
    </div>
  );
}
