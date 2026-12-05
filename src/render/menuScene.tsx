import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { makeTextures } from './textures';
import { MonsterView, type MonsterLike } from './carniceiro';
import { lockerBodyGeo, lockerDoorGeo } from './objects/models';
import { Flicker } from './flicker';
import { ScreenPass } from './ps2';
import { smoothNoise } from './anim';
import { LockerTease } from './menuLocker';
import type { FxValues } from './screenFx';
import { rng } from '../sim/rng';

/**
 * The main menu's backdrop: a dim school corridor with lockers along the walls and a flickering fluorescent tube.
 * At the far end, a locker faces the camera; now and then its door creaks open a crack and the Carniceiro is
 * barely seen inside (menuLocker.ts), before the door is pulled shut.
 */
const FOG = 0x0c0f11, END_Z = -9.2;
const FAR_LOCKER = { id: 0, level: 0, cx: -0.5, cz: END_Z - 0.5, dx: 0, dz: 1, locked: false, lockUsed: false };

function Corridor({ ps2 }: { ps2: boolean }) {
  const { scene, camera, gl, pointer } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const tease = useMemo(() => new LockerTease(rng((Math.random() * 1e9) | 0)), []);
  const st = useRef<{ mv: MonsterView; door: THREE.Group; tube: THREE.PointLight; far: THREE.PointLight; glow: THREE.PointLight; tubeMat: THREE.MeshBasicMaterial; farMat: THREE.MeshBasicMaterial; screen: ScreenPass; f1: Flicker; f2: Flicker; t: number; px: number; py: number } | null>(null);
  const fake = useRef<MonsterLike>({ x: 0, y: 0, z: END_Z - 0.12, yaw: 0, state: 'wait', t: 0, chasing: false, lockerId: 0 });
  const fx = useMemo<FxValues>(() => ({ blood: 0, aberration: 0.0015, vignette: 0.6, desat: 0.2, warp: 0, dark: 0, beat: 0 }), []);

  useEffect(() => {
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [], texs: THREE.Texture[] = [];
    const rep = (t: THREE.Texture, x: number, y: number) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.needsUpdate = true; texs.push(c); return c; };
    const lam = (o: THREE.MeshLambertMaterialParameters) => { const m = new THREE.MeshLambertMaterial(o); mats.push(m); return m; };
    const g = new THREE.Group();
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.06);

    // shell of the corridor: 3 m wide, 3 m high, from just behind the camera to the far wall
    const plane = (w: number, h: number) => { const p = new THREE.PlaneGeometry(w, h); geos.push(p); return p; };
    const zc = (2 + END_Z - 0.6) / 2, zl = 2 - (END_Z - 0.6);
    const floor = new THREE.Mesh(plane(3, zl), lam({ map: rep(tex.floor, 3, zl) })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zc);
    const ceil = new THREE.Mesh(plane(3, zl), lam({ map: rep(tex.ceil, 1.5, zl / 2) })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3, zc);
    const wallMat = lam({ map: rep(tex.wall, zl / 3, 1) });
    const wl = new THREE.Mesh(plane(zl, 3), wallMat); wl.rotation.y = Math.PI / 2; wl.position.set(-1.5, 1.5, zc);
    const wr = new THREE.Mesh(plane(zl, 3), wallMat); wr.rotation.y = -Math.PI / 2; wr.position.set(1.5, 1.5, zc);
    const back = new THREE.Mesh(plane(3, 3), lam({ map: rep(tex.wall, 1, 1) })); back.position.set(0, 1.5, END_Z - 0.6);
    g.add(floor, ceil, wl, wr, back);

    // lockers along both walls, in groups, a few doors left ajar
    const body = lockerBodyGeo(), doorGeo = lockerDoorGeo(); geos.push(body, doorGeo);
    const metal = lam({ map: tex.metal, color: 0xb4bfc4 }), metalFar = lam({ map: tex.metal, color: 0x9aa6ac });
    const R = rng(77);
    const locker = (x: number, z: number, rot: number, ajar: number) => {
      const l = new THREE.Group(); l.position.set(x, 0, z); l.rotation.y = rot + (R.next() - 0.5) * 0.03;
      const d = new THREE.Group(); d.position.set(-0.45, 0, 0.43); d.rotation.y = -ajar; d.add(new THREE.Mesh(doorGeo, metal));
      l.add(new THREE.Mesh(body, metal), d); g.add(l);
    };
    for (const side of [-1, 1]) for (let z = -1.6; z > END_Z + 1.2; z -= 0.96) {
      if ((side > 0 && (z < -3.4 && z > -5.5)) || (side < 0 && z < -6.2 && z > -7.3)) continue; // gaps: a doorway, a bare stretch
      locker(side * 1.05, z, side < 0 ? Math.PI / 2 : -Math.PI / 2, z < -3 && R.next() < 0.2 ? 0.08 + R.next() * 0.17 : 0); // ajar, but never across the view
    }
    // the far locker, facing the camera: its door is the one that opens
    const farL = new THREE.Group(); farL.position.set(0, 0, END_Z);
    const door = new THREE.Group(); door.position.set(-0.45, 0, 0.43); door.add(new THREE.Mesh(doorGeo, metalFar));
    farL.add(new THREE.Mesh(body, metalFar), door); g.add(farL);

    // lights: a flickering tube halfway, a weaker one over the far locker, a dim red glow inside it
    const tubeGeo = new THREE.BoxGeometry(0.12, 0.05, 1.2); geos.push(tubeGeo);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xdfeef2 }), farMat = new THREE.MeshBasicMaterial({ color: 0xb9c8cc }); mats.push(tubeMat, farMat);
    const t1 = new THREE.Mesh(tubeGeo, tubeMat); t1.position.set(0, 2.96, -3.5);
    const t2 = new THREE.Mesh(tubeGeo, farMat); t2.position.set(0, 2.96, END_Z + 1.4);
    const tube = new THREE.PointLight(0xd6e6ec, 30, 12, 1.3); tube.position.set(0, 2.7, -3.5);
    const far = new THREE.PointLight(0xa9bcc2, 16, 8, 1.3); far.position.set(0, 2.7, END_Z + 1.4);
    const glow = new THREE.PointLight(0xff2a14, 0, 1.3, 1.6); glow.position.set(0.1, 1.5, END_Z + 0.05); // inside the locker: it lights him, and spills only through the crack
    const amb = new THREE.AmbientLight(0x3a464d, 1.6);
    g.add(t1, t2, tube, far, glow, amb);

    const mv = new MonsterView(tex, { lockers: [FAR_LOCKER] });
    mv.group.scale.setScalar(0.82);
    g.add(mv.group); scene.add(g);
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(0.1, 1.5, 1.6); cam.lookAt(-0.05, 1.15, END_Z);
    st.current = { mv, door, tube, far, glow, tubeMat, farMat, screen: new ScreenPass(), f1: new Flicker(), f2: new Flicker(), t: 0, px: 0, py: 0 };
    (window as unknown as Record<string, unknown>).__menu = { tease, mv, camera, scene };
    return () => {
      scene.remove(g); mv.dispose(); st.current?.screen.dispose(); st.current = null;
      geos.forEach((x) => x.dispose()); mats.forEach((x) => x.dispose()); texs.forEach((x) => x.dispose()); Object.values(tex).forEach((x) => x.dispose());
    };
  }, [scene, camera, tex, tease]);

  useFrame((_, delta) => {
    const s = st.current; if (!s) return;
    const dt = Math.min(delta, 0.1); s.t += dt;
    tease.update(dt);
    s.door.rotation.y = -tease.door;
    // he stands deep in the locker, mostly in the dark: only shown while the door is open
    const m = fake.current; m.t += dt;
    s.mv.update(dt, m, camera);
    s.mv.group.visible = tease.reveal > 0.02;
    s.glow.intensity = tease.reveal * 2.5;
    // fluorescent flicker; the far tube is dying, and it gets worse while he is out
    const a = s.f1.step(dt, 0.35), b = s.f2.step(dt, 0.6 + tease.reveal * 0.4);
    s.tube.intensity = 30 * a; s.tubeMat.color.setScalar(0.25 + 0.7 * a);
    s.far.intensity = 16 * b * (1 - tease.reveal * 0.5); s.farMat.color.setScalar(0.2 + 0.6 * b);
    // the camera breathes and drifts a little toward the mouse; it narrows in, slowly, while he is there
    s.px += (pointer.x - s.px) * Math.min(1, dt * 1.5); s.py += (pointer.y - s.py) * Math.min(1, dt * 1.5);
    const cam = camera as THREE.PerspectiveCamera, n = (k: number) => smoothNoise(s.t * 0.35, k);
    cam.position.set(0.1 + s.px * 0.12 + n(1) * 0.03, 1.5 + s.py * 0.06 + Math.sin(s.t * 1.4) * 0.008, 1.6 + n(2) * 0.04);
    cam.lookAt(-0.05 + n(3) * 0.08, 1.15 + n(4) * 0.04, END_Z);
    cam.rotateZ(n(5) * 0.012);
    const fov = 50 - tease.reveal * 3;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    fx.aberration = 0.0015 + tease.reveal * 0.002; fx.vignette = 0.6 + tease.reveal * 0.12;
    s.screen.render(gl, scene, camera, ps2, fx, s.t);
  }, 1);
  return null;
}

export function MenuBackground({ ps2 }: { ps2: boolean }) {
  return (
    <Canvas className="menu-bg" camera={{ fov: 50, near: 0.08, far: 40 }} dpr={[1, 1.5]} gl={{ antialias: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
      <Corridor ps2={ps2} />
    </Canvas>
  );
}
