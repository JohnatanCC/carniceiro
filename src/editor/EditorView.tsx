import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { H, W, idx, CEIL } from '../sim/map';
import { parseLayout } from '../sim/layout';
import { makeTextures, type Textures } from '../render/textures';
import { buildWorld, isWallMat } from '../render/world';
import { Dynamic, type GameLike } from '../render/objects';
import type { LightFn } from '../render/builder';
import { toLayout, exitFront, type EditMap, type Cell } from './model';
import { wallFinish, DEFAULT_WALL } from '../sim/finishes';

export type WallMode = 'alta' | 'cortada' | 'baixa';
export const WALL_H: Record<WallMode, number> = { alta: H, cortada: 1.15, baixa: 0.14 };
export interface Preview { cells: Cell[]; ok: boolean; h: number }
/** (fx, fz): where the pointer is inside its cell, 0–1 (the decal tool picks the wall side from it). */
export interface PointerInfo { button: number; shift: boolean; fx: number; fz: number }
export type ViewMode = 'planta' | '3d';
export interface Measure { at: Cell; text: string }
export interface ViewProps {
  map: EditMap; level: number; wallMode: WallMode; rot: number; mode: ViewMode; grid: boolean; measure: Measure | null;
  preview: Preview | null; hover: Cell | null; selected: Cell | null; regionCells: number[] | null;
  /** the size being looked at: its closed cells (shaded) and the rubble that will close them */
  closed?: { shut: Cell[]; rubble: Cell[] } | null;
  onPointer(kind: 'down' | 'move' | 'up' | 'leave', cell: Cell | null, e: PointerInfo): void;
}

/** Even editor light: brighter from above and from one side, so walls and objects read at a glance. */
const flat: LightFn = (_x, _y, _z, nx, ny, nz) => { const k = 0.34 + 0.2 * Math.max(0, ny) + 0.09 * nx + 0.05 * nz; return [k, k * 0.97, k * 0.92]; };
const PITCH = 0.62, TOP = Math.PI / 2 - 0.0005;
const pitchOf = (m: ViewMode) => (m === 'planta' ? TOP : PITCH);
const yawOf = (m: ViewMode, rot: number) => (m === 'planta' ? 0 : Math.PI / 4) + (rot * Math.PI) / 2;

export default function EditorView(p: ViewProps) {
  return (
    <Canvas orthographic dpr={[1, 2]} camera={{ zoom: 22, near: -500, far: 500, position: [0, 50, 0] }}
      onCreated={({ gl }) => { gl.localClippingEnabled = true; gl.setClearColor(0x0b0c0d); }}
      onContextMenu={(e) => e.preventDefault()}>
      <Scene {...p} />
    </Canvas>
  );
}

function Scene(p: ViewProps) {
  const { camera, gl } = useThree();
  const tex = useMemo<Textures>(() => makeTextures(), []);
  useEffect(() => () => Object.values(tex).forEach((t) => t.dispose()), [tex]);

  // the map, drawn with the game's own builders (rebuilt on every change)
  const built = useMemo(() => {
    const layout = toLayout(p.map), problems: string[] = [];
    const gm = parseLayout(layout, problems);
    const group = new THREE.Group();
    let world;
    try { world = buildWorld(gm, tex, { light: flat, ceilings: false, decals: true, exit: !!p.map.exit }); }
    catch { world = buildWorld(gm, tex, { light: flat, ceilings: false, decals: true, exit: !!p.map.exit, decor: false, furniture: false }); }
    const fake = { map: gm, monster: { x: -99, y: -99, z: -99, state: 'patrol', fog: false, lockerId: -1 }, player: { action: null } } as unknown as GameLike;
    const dyn = new Dynamic(fake, flat, tex);
    for (let k = 0; k < 3; k++) dyn.update(0.016);
    group.add(world.group, dyn.group);
    const wallMats = new Set(Object.entries(world.mats).filter(([k]) => isWallMat(k)).map(([, m]) => m));
    return { group, gm, wallMats, dispose() { world.dispose(); dyn.dispose(); } };
  }, [p.map, tex]);
  useEffect(() => () => built.dispose(), [built]);

  // clipping: hide the other floor; cut the walls to the chosen height
  const planes = useMemo(() => ({ floor: new THREE.Plane(), wall: new THREE.Plane() }), []);
  useEffect(() => {
    const y0 = p.level * H;
    if (p.level === 0) planes.floor.set(new THREE.Vector3(0, -1, 0), H - 0.03); else planes.floor.set(new THREE.Vector3(0, 1, 0), -(H - 0.05));
    planes.wall.set(new THREE.Vector3(0, -1, 0), y0 + WALL_H[p.wallMode]);
    built.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m) return;
      m.clippingPlanes = built.wallMats.has(m) ? [planes.floor, planes.wall] : [planes.floor];
    });
  }, [built, p.level, p.wallMode, planes]);

  // camera: isometric, turns in 90° steps, zoom with the wheel, pan with right/middle drag or WASD/arrows
  const view = useRef({ tx: p.map.size / 2, tz: p.map.size / 2, yaw: yawOf(p.mode, p.rot), pitch: pitchOf(p.mode), pan: null as null | { x: number; y: number } });
  const { size: screen } = useThree();
  useEffect(() => {
    // start framed on the whole lot (in 3D its diamond is about 1.45 × side wide and 0.85 × side tall on screen; from above it is a square plus the rulers)
    view.current.tx = p.map.size / 2; view.current.tz = p.map.size / 2;
    const c = camera as THREE.OrthographicCamera, s = p.map.size;
    c.zoom = p.mode === 'planta' ? Math.max(4, Math.min((screen.width - 120) / s, (screen.height - 90) / s)) : Math.max(6, Math.min(screen.width / (s * 1.45), screen.height / (s * 0.9)));
    c.updateProjectionMatrix();
  }, [p.map.size, p.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const keys = useRef(new Set<string>());
  const levelRef = useRef(p.level); levelRef.current = p.level;
  useEffect(() => {
    const el = gl.domElement;
    // zoom toward the point under the mouse: the ground spot under it stays put
    const ground = (e: WheelEvent, c: THREE.OrthographicCamera) => {
      const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), c);
      return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -levelRef.current * H), new THREE.Vector3());
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = camera as THREE.OrthographicCamera, before = ground(e, c);
      c.zoom = Math.max(4, Math.min(90, c.zoom * Math.exp(-e.deltaY * 0.0015))); c.updateProjectionMatrix(); c.updateMatrixWorld();
      const after = ground(e, c);
      if (before && after) { view.current.tx += before.x - after.x; view.current.tz += before.z - after.z; }
    };
    const down = (e: PointerEvent) => { if (e.button === 1 || e.button === 2) { view.current.pan = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); } };
    const move = (e: PointerEvent) => {
      const v = view.current; if (!v.pan) return;
      const z = (camera as THREE.OrthographicCamera).zoom, dx = (e.clientX - v.pan.x) / z, dy = (e.clientY - v.pan.y) / z;
      v.pan = { x: e.clientX, y: e.clientY };
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      v.tx += -dx * c - (dy / Math.sin(v.pitch)) * s; v.tz += dx * s - (dy / Math.sin(v.pitch)) * c;
    };
    const up = () => { view.current.pan = null; };
    const typing = () => { const a = document.activeElement; return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement; };
    const kd = (e: KeyboardEvent) => { if (!typing()) keys.current.add(e.code); };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.code);
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', () => keys.current.clear());
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, [camera, gl]);
  useFrame((_, dt) => {
    const v = view.current, k = keys.current, sp = 18 * dt;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    v.tx += (-f * s + r * c) * sp; v.tz += (-f * c - r * s) * sp;
    v.tx = Math.max(-4, Math.min(W + 4, v.tx)); v.tz = Math.max(-4, Math.min(W + 4, v.tz));
    // ease the turn and the tilt (Planta looks straight down, north up)
    const ease = Math.min(1, dt * 10);
    v.yaw += (yawOf(p.mode, p.rot) - v.yaw) * ease; v.pitch += (pitchOf(p.mode) - v.pitch) * ease;
    const ty = p.level * H, d = 60;
    camera.position.set(v.tx + Math.sin(v.yaw) * Math.cos(v.pitch) * d, ty + Math.sin(v.pitch) * d, v.tz + Math.cos(v.yaw) * Math.cos(v.pitch) * d);
    // "up" on screen is the way the camera faces over the ground: works for the tilted view and for straight down
    camera.up.set(-Math.sin(v.yaw), 0, -Math.cos(v.yaw));
    camera.lookAt(v.tx, ty, v.tz);
  });

  const cellOf = (e: ThreeEvent<PointerEvent>): Cell => [Math.floor(e.point.x), Math.floor(e.point.z)];
  const info = (e: ThreeEvent<PointerEvent>): PointerInfo => ({ button: e.nativeEvent.button, shift: e.nativeEvent.shiftKey, fx: e.point.x - Math.floor(e.point.x), fz: e.point.z - Math.floor(e.point.z) });
  const y0 = p.level * H;
  return (
    <>
      <primitive object={built.group} />
      <Ground size={p.map.size} y={y0} />
      <WallCaps map={p.map} level={p.level} y={y0 + Math.min(WALL_H[p.wallMode], H - 0.06)} tex={tex} />
      {p.grid && <Grid size={p.map.size} y={y0} />}
      <Rulers size={p.map.size} y={y0} hover={p.hover} />
      {p.measure && <Label text={p.measure.text} x={p.measure.at[0] + 1} y={y0 + 0.6} z={p.measure.at[1] + 1} color="#f4ecdd" bg="rgba(158,28,22,0.92)" h={18} ox={10} oz={10} />}
      <Markers map={p.map} level={p.level} />
      <mesh position={[W / 2, y0, W / 2]} rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={(e) => { if (e.nativeEvent.button === 0) p.onPointer('down', cellOf(e), info(e)); }}
        onPointerMove={(e) => p.onPointer('move', cellOf(e), info(e))}
        onPointerUp={(e) => { if (e.nativeEvent.button === 0) p.onPointer('up', cellOf(e), info(e)); }}
        onPointerLeave={(e) => p.onPointer('leave', null, info(e))}>
        <planeGeometry args={[W * 3, W * 3]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {p.regionCells && <CellTint cells={p.regionCells.map((i) => [i % W, Math.floor(i / W)] as Cell)} y={y0 + 0.02} color="#9e1c16" opacity={0.28} h={0.01} />}
      {p.closed && p.closed.shut.length > 0 && <CellTint cells={p.closed.shut} y={y0} color="#4a0f0b" opacity={0.85} h={3.4} />}
      {p.closed && p.closed.rubble.length > 0 && <CellTint cells={p.closed.rubble} y={y0} color="#c07a2c" opacity={0.75} h={1.2} />}
      {p.preview && <CellTint cells={p.preview.cells} y={y0} color={p.preview.ok ? '#e6dccb' : '#e0473a'} opacity={0.38} h={p.preview.h} />}
      {p.hover && <CellBox cell={p.hover} y={y0} h={0.04} color="#e6dccb" />}
      {p.selected && <CellBox cell={p.selected} y={y0} h={2.1} color="#e0473a" />}
    </>
  );
}

/** Dark ground around the lot, a lighter lot and its border. */
function Ground({ size, y }: { size: number; y: number }) {
  const border = useMemo(() => new THREE.EdgesGeometry(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(size / 2, 0, size / 2)), [size]);
  useEffect(() => () => border.dispose(), [border]);
  return (
    <group>
      <mesh position={[W / 2, y - 0.04, W / 2]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[W * 3, W * 3]} /><meshBasicMaterial color="#0d0e10" /></mesh>
      <mesh position={[size / 2, y - 0.03, size / 2]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[size, size]} /><meshBasicMaterial color="#1a1c1f" /></mesh>
      <lineSegments geometry={border} position={[0, y + 0.014, 0]}><lineBasicMaterial color="#6b625a" /></lineSegments>
    </group>
  );
}

/** The cut leaves walls hollow; a lid on every wall cell at the cut height, in that wall's own finish, so walls read as solid from above. */
function WallCaps({ map, level, y, tex }: { map: EditMap; level: number; y: number; tex: Textures }) {
  const parts = useMemo(() => {
    const by = new Map<string, number[][]>(), n = map.size;
    const solid = (x: number, z: number) => x < 0 || z < 0 || x >= n || z >= n || map.grid[level][z][x] === '#';
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      if (map.grid[level][z][x] !== '#') continue;
      // cells inside a thick block of wall are drawn darker, so the wall edges still read
      const inner = solid(x - 1, z) && solid(x + 1, z) && solid(x, z - 1) && solid(x, z + 1) && solid(x - 1, z - 1) && solid(x + 1, z + 1) && solid(x - 1, z + 1) && solid(x + 1, z - 1);
      const id = (map.paint[level][z][x] === ' ' ? DEFAULT_WALL : map.paint[level][z][x]) + (inner ? ':in' : '');
      let a = by.get(id); if (!a) by.set(id, a = [[], []]);
      a[0].push(x, 0, z, x, 0, z + 1, x + 1, 0, z + 1, x, 0, z, x + 1, 0, z + 1, x + 1, 0, z);
      a[1].push(x / 2, z / 2, x / 2, (z + 1) / 2, (x + 1) / 2, (z + 1) / 2, x / 2, z / 2, (x + 1) / 2, (z + 1) / 2, (x + 1) / 2, z / 2);
    }
    return [...by].map(([id, [pos, uv]]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const fin = wallFinish(id.split(':')[0]), inner = id.endsWith(':in');
      // the lid shows the upper part of the wall (for a half wall, its plaster)
      const base = `${fin.tex}_a`, tint = fin.tint ?? 0xffffff;
      // darker than the faces, so the top of a wall stands apart from the floor next to it
      const mat = new THREE.MeshBasicMaterial({ map: tex[base], color: new THREE.Color(tint).multiplyScalar(inner ? 0.3 : 0.74) });
      return { id, g, mat };
    });
  }, [map, level, tex]);
  useEffect(() => () => parts.forEach((p) => { p.g.dispose(); p.mat.dispose(); }), [parts]);
  return <group position={[0, y, 0]}>{parts.map((p) => <mesh key={p.id} geometry={p.g} material={p.mat} />)}</group>;
}

const lines = (pts: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g; };
/** The measuring grid, drawn just above the floors: a line every metre, a stronger one every 5 m, and the two middle lines in red. */
function Grid({ size, y }: { size: number; y: number }) {
  const g = useMemo(() => {
    const thin: number[] = [], five: number[] = [], mid: number[] = [], m = size / 2;
    for (let k = 0; k <= size; k++) {
      const to = k === m ? mid : k % 5 === 0 ? five : thin;
      to.push(k, 0, 0, k, 0, size, 0, 0, k, size, 0, k);
    }
    return { thin: lines(thin), five: lines(five), mid: lines(mid) };
  }, [size]);
  useEffect(() => () => { g.thin.dispose(); g.five.dispose(); g.mid.dispose(); }, [g]);
  return (
    <group position={[0, y + 0.02, 0]}>
      <lineSegments geometry={g.thin} renderOrder={2}><lineBasicMaterial color="#e6dccb" transparent opacity={0.13} depthWrite={false} /></lineSegments>
      <lineSegments geometry={g.five} renderOrder={2}><lineBasicMaterial color="#e6dccb" transparent opacity={0.4} depthWrite={false} /></lineSegments>
      <lineSegments geometry={g.mid} renderOrder={3}><lineBasicMaterial color="#e0473a" transparent opacity={0.85} depthWrite={false} /></lineSegments>
    </group>
  );
}

/** Text on a little card that always faces the camera, h pixels tall on screen whatever the zoom; ox/oz push it out by that many pixels along X/Z. */
function Label({ text, x, y, z, color = '#cfc8b8', bg, h = 14, ox = 0, oz = 0 }: { text: string; x: number; y: number; z: number; color?: string; bg?: string; h?: number; ox?: number; oz?: number }) {
  const ref = useRef<THREE.Sprite>(null);
  const { tex, aspect } = useMemo(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, px = 64;
    g.font = `bold ${px * 0.62}px system-ui, sans-serif`;
    const w = Math.ceil(g.measureText(text).width + px * 0.5);
    c.width = w; c.height = px;
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, px); }
    g.font = `bold ${px * 0.62}px system-ui, sans-serif`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, px * 0.54);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return { tex: t, aspect: w / px };
  }, [text, color, bg]);
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame(({ camera }) => {
    const sp = ref.current; if (!sp) return;
    const k = 1 / (camera as THREE.OrthographicCamera).zoom;
    sp.scale.set(h * aspect * k, h * k, 1); sp.position.set(x + ox * k, y, z + oz * k);
  });
  return <sprite ref={ref} position={[x, y, z]} renderOrder={9}><spriteMaterial map={tex} depthTest={false} transparent /></sprite>;
}

/** Metre marks along the north and west edges (every 5 m, and MEIO in red at the middle), and the hovered row and column. */
function Rulers({ size, y, hover }: { size: number; y: number; hover: Cell | null }) {
  const m = size / 2, marks: number[] = [];
  for (let k = 0; k <= size; k += 5) if (Math.abs(k - m) > 1.5) marks.push(k);
  const cross = useMemo(() => hover ? lines([hover[0] + 0.5, 0, -1.4, hover[0] + 0.5, 0, size, -1.4, 0, hover[1] + 0.5, size, 0, hover[1] + 0.5]) : null, [hover, size]);
  useEffect(() => () => cross?.dispose(), [cross]);
  return (
    <group>
      {marks.map((k) => <Label key={'n' + k} text={String(k)} x={k} y={y + 0.05} z={0} oz={-11} />)}
      {marks.map((k) => <Label key={'w' + k} text={String(k)} x={0} y={y + 0.05} z={k} ox={-14} />)}
      <Label text="MEIO" x={m} y={y + 0.05} z={0} oz={-11} color="#ff6a5c" />
      <Label text="MEIO" x={0} y={y + 0.05} z={m} ox={-22} color="#ff6a5c" />
      <Label text="NORTE ↑" x={m} y={y + 0.05} z={0} oz={-30} color="#8f877c" h={12} />
      {hover && <Label text={String(hover[0])} x={hover[0] + 0.5} y={y + 0.06} z={0} oz={-11} color="#f4ecdd" bg="rgba(30,31,34,0.95)" h={16} />}
      {hover && <Label text={String(hover[1])} x={0} y={y + 0.06} z={hover[1] + 0.5} ox={-14} color="#f4ecdd" bg="rgba(30,31,34,0.95)" h={16} />}
      {cross && <lineSegments geometry={cross} position={[0, y + 0.025, 0]} renderOrder={3}><lineBasicMaterial color="#e6dccb" transparent opacity={0.3} depthWrite={false} /></lineSegments>}
    </group>
  );
}

const _m = new THREE.Matrix4();
function CellTint({ cells, y, color, opacity, h }: { cells: Cell[]; y: number; color: string; opacity: number; h: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.max(1, cells.length);
  useEffect(() => {
    const m = ref.current; if (!m) return;
    cells.forEach(([x, z], i) => m.setMatrixAt(i, _m.makeScale(1, Math.max(0.01, h), 1).setPosition(x + 0.5, y + Math.max(0.01, h) / 2, z + 0.5)));
    m.count = cells.length; m.instanceMatrix.needsUpdate = true;
  }, [cells, y, h]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} key={n} renderOrder={5}>
      <boxGeometry args={[0.96, 1, 0.96]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </instancedMesh>
  );
}
function CellBox({ cell: [x, z], y, h, color }: { cell: Cell; y: number; h: number; color: string }) {
  const geo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, h, 1.02)), [h]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <lineSegments geometry={geo} position={[x + 0.5, y + h / 2, z + 0.5]} renderOrder={6}><lineBasicMaterial color={color} depthTest={false} transparent /></lineSegments>;
}

/** Start, exit, Carniceiro and lamps: bright tokens that stay visible whatever the wall height. */
function Markers({ map, level }: { map: EditMap; level: number }) {
  const y0 = level * H;
  const lamps = useMemo(() => {
    const out: { x: number; z: number; warm: boolean; post: boolean }[] = [];
    for (let z = 0; z < map.size; z++) for (let x = 0; x < map.size; x++) {
      const c = map.grid[level][z][x];
      if (c === '*' || c === '+' || c === 'y') out.push({ x, z, warm: c === '*', post: c === 'y' });
    }
    return out;
  }, [map, level]);
  const front = map.exit ? exitFront(map, map.exit.cx, map.exit.cz) : null;
  return (
    <group>
      {level === 0 && map.spawn && (
        <group position={[map.spawn.x + 0.5, y0 + 0.05, map.spawn.z + 0.5]} rotation={[0, map.spawn.yaw, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.32, 0.44, 24]} /><meshBasicMaterial color="#7ed36a" /></mesh>
          <mesh position={[0, 0.02, -0.18]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.26, 3]} /><meshBasicMaterial color="#7ed36a" /></mesh>
          <mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.16, 0.22, 1.6, 8]} /><meshBasicMaterial color="#3d6b2e" transparent opacity={0.85} /></mesh>
        </group>
      )}
      {map.monster && map.monster.level === level && (
        <group position={[map.monster.x + 0.5, y0, map.monster.z + 0.5]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}><ringGeometry args={[0.32, 0.46, 24]} /><meshBasicMaterial color="#e0473a" /></mesh>
          <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.2, 0.28, 2.3, 8]} /><meshBasicMaterial color="#5a1410" transparent opacity={0.9} /></mesh>
          <mesh position={[0, 2.45, 0]}><sphereGeometry args={[0.22, 10, 8]} /><meshBasicMaterial color="#2a0806" /></mesh>
        </group>
      )}
      {level === 0 && map.exit && front && (
        <mesh position={[(map.exit.cx + front[0]) / 2 + 0.5, 0.06, (map.exit.cz + front[1]) / 2 + 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.35, 0.5, 4]} /><meshBasicMaterial color="#3d9b4a" />
        </mesh>
      )}
      {lamps.map((l) => (
        <mesh key={`${l.x},${l.z}`} position={[l.x + 0.5, y0 + (l.post ? 1.6 : Math.min(CEIL, 2.2)), l.z + 0.5]}>
          <octahedronGeometry args={[l.post ? 0.2 : 0.16]} /><meshBasicMaterial color={l.warm ? '#f2c76a' : '#a8d4ea'} />
        </mesh>
      ))}
    </group>
  );
}
export const cellKey = (level: number, x: number, z: number) => `${level},${idx(x, z)}`;
