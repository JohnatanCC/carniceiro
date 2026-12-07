import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeTextures, TEXTURE_URLS } from './render/textures';
import { SURFACES, MATERIALS, DECALS, VARIANTS, surfaceKey, decalKey } from './render/textureSet';
import { WALL_FINISHES, FLOOR_FINISHES } from './sim/finishes';
import { parseLayout, type LayoutDef } from './sim/layout';
import { W } from './sim/map';
import { buildWorld } from './render/world';

/**
 * Showcase page (?vitrine=texturas): every PNG at 4× with its name, and a 3D block of 24 m corridors, one per floor
 * finish, with the wall finishes in turn, to check sharpness, shimmer and repetition up close and far away.
 */
const LEN = 24;
const N = FLOOR_FINISHES.length;
/** corridor k: rows 1 + 3k and 2 + 3k, between the wall rows 3k and 3 + 3k */
function corridors(): LayoutDef {
  const rows: string[] = [], paint: string[] = [];
  for (let k = 0; k <= N; k++) {
    const wall = WALL_FINISHES[k % WALL_FINISHES.length].id;
    rows.push('#'.repeat(LEN + 2)); paint.push(wall.repeat(LEN + 2));
    if (k === N) break;
    const fl = FLOOR_FINISHES[k].id;
    for (let r = 0; r < 2; r++) { rows.push('#' + '.'.repeat(LEN) + '#'); paint.push(wall + fl.repeat(LEN) + wall); }
  }
  const pad = (a: string[], fill: string) => { const out = a.map((r) => r.padEnd(W, fill)); while (out.length < W) out.push(fill.repeat(W)); return out; };
  return {
    floors: [pad(rows, '#'), pad([], '#')], paint: [pad(paint, ' '), pad([], ' ')], zones: [], ramps: [], marks: {},
    spawn: { x: 2, z: 2, yaw: 0 }, monsterSpawn: { level: 0, x: 3, z: 2 }, exit: { x: 1.5, z: 1.5, cx: 0, cz: 1 },
  };
}
const flat = () => [0.62, 0.6, 0.56] as [number, number, number];

function Corridors({ view }: { view: { k: number; far: boolean } }) {
  const { scene, camera, gl } = useThree();
  const tex = useMemo(() => makeTextures(), []);
  const orbit = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl]);
  useEffect(() => {
    const world = buildWorld(parseLayout(corridors(), []), tex, { light: flat, exit: false, furniture: false, decor: false });
    scene.background = new THREE.Color(0x0c0d0f);
    scene.add(world.group);
    return () => { scene.remove(world.group); world.dispose(); };
  }, [scene, tex]);
  useEffect(() => () => { orbit.dispose(); Object.values(tex).forEach((t) => t.dispose()); }, [orbit, tex]);
  useEffect(() => {
    // stand at the west end of corridor k, eyes at 1.6 m; "far" looks from the east end so the far wall is 24 m away
    const z = 2 + 3 * view.k, x0 = view.far ? LEN + 0.5 : 1.5;
    camera.position.set(x0, 1.6, z); orbit.target.set(view.far ? x0 - 2 : x0 + 2, 1.4, z); orbit.update();
  }, [view, camera, orbit]);
  return null;
}

const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 11, color: '#bbb' };
const img = (w: number, h: number): React.CSSProperties => ({ width: w * 4, height: h * 4, imageRendering: 'pixelated', background: '#8f897e', outline: '1px solid #000' });

export default function VitrineTexturas() {
  const [view, setView] = useState({ k: 0, far: false });
  const btn = (on: boolean): React.CSSProperties => ({ margin: 2, padding: '3px 7px', cursor: 'pointer', background: on ? '#6b2a22' : '#1c1d20', color: '#ddd', border: '1px solid #333', fontSize: 12 });
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', fontFamily: 'system-ui, sans-serif', background: '#121315' }}>
      <div style={{ width: '46%', overflow: 'auto', padding: 12 }}>
        <b style={{ color: '#ddd' }}>Superfícies (a · b · c)</b>
        {SURFACES.map((s) => (
          <div key={s.id} style={{ display: 'flex', gap: 10, margin: '8px 0', alignItems: 'flex-end' }}>
            {VARIANTS.map((v) => <div key={v} style={cell}><img src={TEXTURE_URLS[surfaceKey(s.id, v)]} style={img(64, 64)} alt="" />{s.name} {v}</div>)}
          </div>
        ))}
        <b style={{ color: '#ddd' }}>Materiais</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '8px 0' }}>
          {MATERIALS.map((m) => <div key={m.id} style={cell}><img src={TEXTURE_URLS[m.id]} style={img(64, 64)} alt="" />{m.name}</div>)}
        </div>
        <b style={{ color: '#ddd' }}>Adesivos</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '8px 0' }}>
          {DECALS.map((d) => <div key={d.id} style={cell}><img src={TEXTURE_URLS[decalKey(d.id)]} style={img(d.w, d.h)} alt="" />{d.name}</div>)}
        </div>
      </div>
      <div style={{ flex: 1, position: 'relative' }}>
        <Canvas camera={{ fov: 72, near: 0.08, far: 80 }} dpr={[1, 1.5]}>
          <Corridors view={view} />
        </Canvas>
        <div style={{ position: 'absolute', left: 8, top: 8, background: 'rgba(0,0,0,0.65)', padding: 6, color: '#ccc', fontSize: 12, maxWidth: 360 }}>
          <div>Corredores de {LEN} m (arraste para olhar em volta)</div>
          {FLOOR_FINISHES.map((f, k) => (
            <button key={f.id} style={btn(view.k === k)} onClick={() => setView({ ...view, k })}>{f.name} · {WALL_FINISHES[k % WALL_FINISHES.length].name} ao norte</button>
          ))}
          <div>
            <button style={btn(!view.far)} onClick={() => setView({ ...view, far: false })}>De perto</button>
            <button style={btn(view.far)} onClick={() => setView({ ...view, far: true })}>Do fundo</button>
          </div>
        </div>
      </div>
    </div>
  );
}
