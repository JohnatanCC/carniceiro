import * as THREE from 'three';

/**
 * Reads a Blockbench project (.bbmodel, the "free"/generic format made of cubes) and builds one rigid-skinned mesh
 * from it: every cube bound to the bone (outliner group) that holds it, so the whole model is a single draw call
 * and the game animates it by turning bones found by name.
 *
 * Blockbench conventions: 16 units = 1 m; group origins and cube from/to are absolute in the unrotated pose;
 * rotations are degrees, Euler order ZYX, about `origin`; UVs are pixels with v counted from the top.
 */
export type V3 = [number, number, number];
export type BBFaceName = 'north' | 'south' | 'east' | 'west' | 'up' | 'down';
export interface BBBone { name: string; /** -1 = root */ parent: number; origin: V3; /** degrees */ rotation: V3 }
export interface BBCube { name: string; bone: number; from: V3; to: V3; origin: V3; rotation: V3; faces: Partial<Record<BBFaceName, { uv: [number, number, number, number]; texture: number }>> }
export interface BBModel { name: string; width: number; height: number; bones: BBBone[]; cubes: BBCube[]; textures: { name: string; source: string }[] }
export const BB_SCALE = 1 / 16;
const FACES: BBFaceName[] = ['north', 'south', 'east', 'west', 'up', 'down'];
const D = Math.PI / 180;

type Json = Record<string, unknown>;
const fail = (what: string): never => { throw new Error(`modelo: ${what}`); };
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const v3 = (v: unknown, what: string, optional = false): V3 => {
  if (v === undefined && optional) return [0, 0, 0];
  if (!nums(v, 3)) fail(`${what} precisa de 3 números`);
  return [...(v as number[])] as V3;
};

/** The parts of a .bbmodel the game uses. Throws Error('modelo: …') naming the cube or bone at fault. */
export function parseBB(json: unknown): BBModel {
  if (!isObj(json) || !Array.isArray(json.elements) || !Array.isArray(json.outliner)) return fail('o arquivo não é um projeto do Blockbench (faltam "elements" e "outliner")');
  const res = isObj(json.resolution) ? json.resolution : {};
  const width = typeof res.width === 'number' ? res.width : 16, height = typeof res.height === 'number' ? res.height : 16;
  const byId = new Map<string, Json>();
  for (const e of json.elements) if (isObj(e) && typeof e.uuid === 'string') byId.set(e.uuid, e);
  const bones: BBBone[] = [], cubes: BBCube[] = [], names = new Set<string>();
  const addCube = (id: string, bone: number, boneName: string) => {
    const e = byId.get(id);
    if (!e) return fail(`o osso "${boneName}" aponta para uma peça que não existe (${id})`);
    const name = typeof e.name === 'string' ? e.name : '?', what = `o cubo "${name}"`;
    if (e.type !== undefined && e.type !== 'cube') fail(`a peça "${name}" é do tipo "${String(e.type)}"; o jogo só lê cubo`);
    const faces: BBCube['faces'] = {}, src = isObj(e.faces) ? e.faces : {};
    for (const f of FACES) {
      const d = src[f]; if (!isObj(d) || typeof d.texture !== 'number') continue;
      if (!nums(d.uv, 4)) fail(`${what}: a face ${f} precisa de 4 números de UV`);
      faces[f] = { uv: [...(d.uv as number[])] as [number, number, number, number], texture: d.texture };
    }
    cubes.push({ name, bone, from: v3(e.from, `${what}: "from"`), to: v3(e.to, `${what}: "to"`), origin: v3(e.origin, `${what}: "origin"`, true), rotation: v3(e.rotation, `${what}: "rotation"`, true), faces });
  };
  const addBone = (g: Json, parent: number) => {
    const name = typeof g.name === 'string' ? g.name : fail('há um grupo sem nome');
    if (names.has(name)) fail(`há dois ossos com o nome "${name}"; o jogo acha os ossos pelo nome`);
    names.add(name);
    const i = bones.push({ name, parent, origin: v3(g.origin, `o osso "${name}": "origin"`, true), rotation: v3(g.rotation, `o osso "${name}": "rotation"`, true) }) - 1;
    for (const c of Array.isArray(g.children) ? g.children : []) { if (typeof c === 'string') addCube(c, i, name); else if (isObj(c)) addBone(c, i); }
  };
  const loose: string[] = [];
  for (const n of json.outliner) { if (typeof n === 'string') loose.push(n); else if (isObj(n)) addBone(n, -1); }
  if (loose.length) {
    if (names.has('raiz')) fail('há cubos soltos fora de qualquer grupo e já existe um osso "raiz"');
    const i = bones.push({ name: 'raiz', parent: -1, origin: [0, 0, 0], rotation: [0, 0, 0] }) - 1;
    for (const id of loose) addCube(id, i, 'raiz');
  }
  const textures = (Array.isArray(json.textures) ? json.textures : []).filter(isObj).map((t) => ({ name: typeof t.name === 'string' ? t.name : '', source: typeof t.source === 'string' ? t.source : '' }));
  return { name: typeof json.name === 'string' ? json.name : '', width, height, bones, cubes, textures };
}

/**
 * Reads the text of a .bbmodel without ever throwing: a file the game cannot read (bad JSON, a mesh or a locator
 * among the cubes, two bones with one name) gives an empty model and the reason, so the game still runs.
 */
export function lerBB(text: string): { model: BBModel; erro: string | null } {
  try { return { model: parseBB(JSON.parse(text)), erro: null }; }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { model: { name: '', width: 16, height: 16, bones: [], cubes: [], textures: [] }, erro: msg.startsWith('modelo: ') ? msg : `modelo: o arquivo não é um JSON válido (${msg})` };
  }
}

export interface BBMesh { mesh: THREE.SkinnedMesh; bones: Map<string, THREE.Bone>; rest: Map<string, { p: THREE.Vector3; q: THREE.Quaternion }> }

/** corners of each face as [x, y, z] picks of from (0) / to (1): top-left, top-right, bottom-left, bottom-right seen from outside */
const CORNERS: Record<BBFaceName, [number, number, number][]> = {
  north: [[1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0]],
  south: [[0, 1, 1], [1, 1, 1], [0, 0, 1], [1, 0, 1]],
  east: [[1, 1, 1], [1, 1, 0], [1, 0, 1], [1, 0, 0]],
  west: [[0, 1, 0], [0, 1, 1], [0, 0, 0], [0, 0, 1]],
  up: [[0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]],
  down: [[0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 0]],
};

/** One rigid-skinned mesh for the whole model, in metres: each cube follows its bone with weight 1. Needs no DOM. */
export function buildBB(model: BBModel, material: THREE.Material): BBMesh {
  const list = model.bones.map((b) => {
    const bone = new THREE.Bone(), po = b.parent >= 0 ? model.bones[b.parent].origin : [0, 0, 0];
    bone.name = b.name; bone.position.set((b.origin[0] - po[0]) * BB_SCALE, (b.origin[1] - po[1]) * BB_SCALE, (b.origin[2] - po[2]) * BB_SCALE);
    bone.rotation.order = 'ZYX'; bone.rotation.set(b.rotation[0] * D, b.rotation[1] * D, b.rotation[2] * D);
    return bone;
  });
  const roots: THREE.Bone[] = [];
  model.bones.forEach((b, i) => { if (b.parent >= 0) list[b.parent].add(list[i]); else roots.push(list[i]); });
  for (const r of roots) r.updateMatrixWorld(true);

  const pos: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], index: number[] = [];
  const v = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'ZYX'), q = new THREE.Quaternion();
  for (const c of model.cubes) {
    const bo = model.bones[c.bone].origin, turned = c.rotation.some((r) => r !== 0), world = list[c.bone].matrixWorld, ft = [c.from, c.to];
    if (turned) q.setFromEuler(e.set(c.rotation[0] * D, c.rotation[1] * D, c.rotation[2] * D));
    for (const f of FACES) {
      const face = c.faces[f]; if (!face) continue;
      const base = pos.length / 3, [u1, v1, u2, v2] = face.uv;
      CORNERS[f].forEach(([ix, iy, iz], k) => {
        v.set(ft[ix][0], ft[iy][1], ft[iz][2]);
        if (turned) v.set(v.x - c.origin[0], v.y - c.origin[1], v.z - c.origin[2]).applyQuaternion(q).set(v.x + c.origin[0], v.y + c.origin[1], v.z + c.origin[2]);
        // into the bone's own space, then out through its rest pose: the bind pose is the rest pose
        v.set((v.x - bo[0]) * BB_SCALE, (v.y - bo[1]) * BB_SCALE, (v.z - bo[2]) * BB_SCALE).applyMatrix4(world);
        pos.push(v.x, v.y, v.z);
        uv.push((k % 2 ? u2 : u1) / model.width, 1 - (k < 2 ? v1 : v2) / model.height);
        si.push(c.bone, 0, 0, 0); sw.push(1, 0, 0, 0);
      });
      index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setIndex(index); geo.computeVertexNormals();
  const mesh = new THREE.SkinnedMesh(geo, material);
  for (const r of roots) mesh.add(r);
  mesh.bind(new THREE.Skeleton(list)); mesh.frustumCulled = false;
  const bones = new Map<string, THREE.Bone>(), rest = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
  for (const b of list) { bones.set(b.name, b); rest.set(b.name, { p: b.position.clone(), q: b.quaternion.clone() }); }
  return { mesh, bones, rest };
}

/** Browser only: a crisp (nearest) sRGB texture from an embedded data URL; it fills in when the image decodes. */
export function bbTexture(source: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(source);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.flipY = true;
  return t;
}
