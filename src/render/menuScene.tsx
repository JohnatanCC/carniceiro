import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { makeTextures } from './textures';
import { wallBands } from './wallBands';
import { wallFinish, DEFAULT_WALL } from '../sim/finishes';
import { MonsterView, type MonsterLike } from './carniceiro';
import { lockerBodyGeo, lockerDoorGeo } from './objects/models';
import { Flicker } from './flicker';
import { ScreenPass } from './ps2';
import { smoothNoise } from './anim';
import { LockerTease } from './menuLocker';
import type { FxValues } from './screenFx';
import { rng } from '../sim/rng';
import { distortionAmount, type MenuMusic } from '../menuMusic';

/**
 * The main menu's backdrop: a dim school corridor with lockers along the walls and a flickering fluorescent tube.
 * At the far end, a locker faces the camera; now and then its door creaks open a crack and the Carniceiro is
 * barely seen inside (menuLocker.ts), before the door is pulled shut. The only real light is the viewer's flashlight,
 * with its beam showing in the dust; the menu music warps while he is there.
 */
const FOG = 0x0a0d0f, END_Z = -9.2, HW = 2.1; // half width: a 4.2 m corridor
const FAR_LOCKER = { id: 0, level: 0, cx: -0.5, cz: END_Z - 0.5, dx: 0, dz: 1, locked: false, lockUsed: false };

function Corridor({ ps2, music }: { ps2: boolean; music?: MenuMusic }) {
  const { scene, camera, gl, pointer } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const tease = useMemo(() => new LockerTease(rng((Math.random() * 1e9) | 0)), []);
  const st = useRef<{ mv: MonsterView; door: THREE.Group; tube: THREE.PointLight; far: THREE.PointLight; glow: THREE.PointLight; tubeMat: THREE.MeshBasicMaterial; farMat: THREE.MeshBasicMaterial; spot: THREE.SpotLight; beam: THREE.ShaderMaterial; screen: ScreenPass; f1: Flicker; f2: Flicker; f3: Flicker; t: number; px: number; py: number } | null>(null);
  const fake = useRef<MonsterLike>({ x: 0, y: 0, z: END_Z - 0.12, yaw: 0, state: 'wait', t: 0, chasing: false, lockerId: 0 });
  const fx = useMemo<FxValues>(() => ({ blood: 0, aberration: 0.0015, vignette: 0.6, desat: 0.2, warp: 0, dark: 0, beat: 0 }), []);

  useEffect(() => {
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [], texs: THREE.Texture[] = [];
    const rep = (t: THREE.Texture, x: number, y: number, oy = 0) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(x, y); c.offset.y = oy; c.needsUpdate = true; texs.push(c); return c; };
    const lam = (o: THREE.MeshLambertMaterialParameters) => { const m = new THREE.MeshLambertMaterial(o); mats.push(m); return m; };
    const g = new THREE.Group();
    scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.06);

    // shell of the corridor: 4.2 m wide, 3 m high, from just behind the camera to the far wall; 2 m per texture tile,
    // walls in the school's green half wall (dado up to 1.2 m, plaster above), as in the game
    const plane = (w: number, h: number) => { const p = new THREE.PlaneGeometry(w, h); geos.push(p); return p; };
    const zc = (2 + END_Z - 0.6) / 2, zl = 2 - (END_Z - 0.6);
    const floor = new THREE.Mesh(plane(2 * HW, zl), lam({ map: rep(tex.floor, HW, zl / 2) })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zc);
    const ceil = new THREE.Mesh(plane(2 * HW, zl), lam({ map: rep(tex.ceil, HW, zl / 2) })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3, zc);
    for (const b of wallBands(wallFinish(DEFAULT_WALL), 3)) {
      const h = b.y1 - b.y0, y = (b.y0 + b.y1) / 2;
      const side = lam({ map: rep(tex[b.map], zl / 2, h / 2, b.y0 / 2), color: b.tint }), end = lam({ map: rep(tex[b.map], HW, h / 2, b.y0 / 2), color: b.tint });
      const wl = new THREE.Mesh(plane(zl, h), side); wl.rotation.y = Math.PI / 2; wl.position.set(-HW, y, zc);
      const wr = new THREE.Mesh(plane(zl, h), side); wr.rotation.y = -Math.PI / 2; wr.position.set(HW, y, zc);
      const back = new THREE.Mesh(plane(2 * HW, h), end); back.position.set(0, y, END_Z - 0.6);
      g.add(wl, wr, back);
    }
    g.add(floor, ceil);

    // lockers along the left wall only, a few doors left ajar; classroom doors on the right
    const body = lockerBodyGeo(), doorGeo = lockerDoorGeo(); geos.push(body, doorGeo);
    const metal = lam({ map: tex.metal, color: 0xb4bfc4 }), metalFar = lam({ map: tex.metal, color: 0x9aa6ac });
    const R = rng(77);
    const locker = (x: number, z: number, rot: number, ajar: number) => {
      const l = new THREE.Group(); l.position.set(x, 0, z); l.rotation.y = rot + (R.next() - 0.5) * 0.03;
      const d = new THREE.Group(); d.position.set(-0.45, 0, 0.43); d.rotation.y = -ajar; d.add(new THREE.Mesh(doorGeo, metal));
      l.add(new THREE.Mesh(body, metal), d); g.add(l);
    };
    for (let z = -1.2; z > END_Z + 1.2; z -= 0.96) {
      if (z < -5.9 && z > -7) continue; // a bare stretch
      locker(-HW + 0.45, z, Math.PI / 2, z < -2.5 && R.next() < 0.25 ? 0.1 + R.next() * 0.3 : 0);
    }
    const box = (w: number, h: number, d: number) => { const b = new THREE.BoxGeometry(w, h, d); geos.push(b); return b; };
    const wood = lam({ map: tex.wood, color: 0x8a7a66 }), frame = lam({ color: 0x1b1d1e }), pane = lam({ color: 0x050607 });
    for (const z of [-2.6, -6.4]) {
      const d = new THREE.Group(); d.position.set(HW - 0.02, 0, z);
      const fr = new THREE.Mesh(box(0.06, 2.25, 1.15), frame); fr.position.y = 1.12;
      const leaf = new THREE.Mesh(box(0.05, 2.1, 0.95), wood); leaf.position.set(-0.03, 1.05, 0);
      const win = new THREE.Mesh(box(0.02, 0.5, 0.35), pane); win.position.set(-0.06, 1.55, 0.18);
      const knob = new THREE.Mesh(box(0.05, 0.05, 0.05), frame); knob.position.set(-0.08, 1.0, -0.36);
      d.add(fr, leaf, win, knob); g.add(d);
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
    const tube = new THREE.PointLight(0xd6e6ec, 2.5, 8, 1.5); tube.position.set(0, 2.7, -3.5);
    const far = new THREE.PointLight(0xa9bcc2, 1.4, 6, 1.5); far.position.set(0, 2.7, END_Z + 1.4);
    const glow = new THREE.PointLight(0xff2a14, 0, 1.3, 1.6); glow.position.set(0.1, 1.5, END_Z + 0.05); // inside the locker: it lights him, and spills only through the crack
    const amb = new THREE.AmbientLight(0x2a3439, 0.18);
    g.add(t1, t2, tube, far, glow, amb);

    const mv = new MonsterView(tex, { lockers: [FAR_LOCKER] });
    mv.group.scale.setScalar(0.82);
    g.add(mv.group); scene.add(g);
    // the flashlight: a spot from the viewer's hand, and its beam showing in the dust
    const spot = new THREE.SpotLight(0xfff0d8, 26, 18, 0.4, 0.7, 1.5); spot.position.set(0.25, -0.22, 0); spot.target.position.set(0.08, -0.12, -1);
    const BEAM_LEN = 8, coneGeo = new THREE.ConeGeometry(Math.tan(0.19) * BEAM_LEN, BEAM_LEN, 48, 1, true); // narrower than the light: the bright core of the beam
    coneGeo.translate(0, -BEAM_LEN / 2, 0); coneGeo.rotateX(Math.PI / 2); geos.push(coneGeo); // apex at the origin, opening along -z
    const beam = new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0.1 }, time: { value: 0 }, len: { value: BEAM_LEN } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vL; uniform float len;
        void main() { vL = -position.z / len; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vL; uniform float strength, time;
        void main() {
          float rim = pow(abs(dot(vN, vV)), 2.5);                       // thick through the middle, thin at the edges
          float fade = (1.0 - vL) * (1.0 - vL) * smoothstep(0.0, 0.05, vL);
          float dust = 0.8 + 0.2 * sin(vL * 47.0 - time * 1.7) * sin(vL * 13.0 + time * 0.9);
          float a = rim * fade * dust * strength;
          gl_FragColor = vec4(vec3(1.0, 0.94, 0.82) * a, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    mats.push(beam);
    const beamMesh = new THREE.Mesh(coneGeo, beam); beamMesh.position.set(0.34, -0.32, 0.05); // from the hand, low and to the right: seen from the side, not from inside
    beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), spot.target.position.clone().sub(beamMesh.position).normalize());
    camera.add(spot, spot.target, beamMesh); scene.add(camera);
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(0.35, 1.5, 1.6); cam.lookAt(-0.05, 1.15, END_Z);
    st.current = { mv, door, tube, far, glow, tubeMat, farMat, spot, beam, screen: new ScreenPass(), f1: new Flicker(), f2: new Flicker(), f3: new Flicker(), t: 0, px: 0, py: 0 };
    (window as unknown as Record<string, unknown>).__menu = { tease, mv, camera, scene, music };
    return () => {
      camera.remove(spot, spot.target, beamMesh); scene.remove(g, camera); mv.dispose(); st.current?.screen.dispose(); st.current = null;
      geos.forEach((x) => x.dispose()); mats.forEach((x) => x.dispose()); texs.forEach((x) => x.dispose()); Object.values(tex).forEach((x) => x.dispose());
    };
  }, [scene, camera, tex, tease, music]);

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
    s.tube.intensity = 2.5 * a; s.tubeMat.color.setScalar(0.08 + 0.3 * a);
    s.far.intensity = 1.4 * b * (1 - tease.reveal * 0.5); s.farMat.color.setScalar(0.05 + 0.25 * b);
    // the flashlight falters while he is out
    const c = s.f3.step(dt, 0.3 + tease.reveal * 0.7) * (1 - tease.reveal * 0.25);
    s.spot.intensity = 26 * c; s.beam.uniforms.strength.value = 0.1 * c; s.beam.uniforms.time.value = s.t;
    music?.setDistortion(distortionAmount(tease.door, tease.reveal), dt);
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

export function MenuBackground({ ps2, music }: { ps2: boolean; music?: MenuMusic }) {
  return (
    <Canvas className="menu-bg" camera={{ fov: 50, near: 0.08, far: 40 }} dpr={[1, 1.5]} gl={{ antialias: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; }}>
      <Corridor ps2={ps2} music={music} />
    </Canvas>
  );
}
