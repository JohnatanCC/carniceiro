import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import type { SnapPlayer, WorldState } from '../sim/match';
import { ALERT_TIME } from '../sim/mrules';
import { scratchList } from '../sim/match';
import { aurasFor, scratchAlpha, type LockerMark } from './matchLook';
import { standInColor, standInGeometry, STAND_IN_H } from './stand-in';

const MAX_SCRATCH = 256, SPIKES_X = 5, SPIKES_Y = 6;

/** A few red slashes on black (additive: black is nothing), the shape of a running dreamer's scratch mark. */
function scratchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  for (const [x0, y0, x1, y1, w] of [[14, 8, 26, 56, 3], [28, 4, 36, 60, 4], [42, 10, 50, 54, 3], [20, 30, 46, 36, 2]]) {
    g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The match's marks: bodies of the fallen, auras seen through walls, the nightmare's alerts and scratch marks, and the
 * spikes on the doors once the time ran out. Rebuilt from the session's view every frame (small lists).
 */
export class MatchMarks {
  readonly group = new THREE.Group();
  private geo = standInGeometry();
  private keyGeo = new THREE.OctahedronGeometry(0.18);
  private ringGeo = new THREE.RingGeometry(0.5, 0.75, 24).rotateX(-Math.PI / 2);
  private beamGeo = new THREE.CylinderGeometry(0.05, 0.05, 4, 6).translate(0, 2, 0);
  private quad = new THREE.PlaneGeometry(0.7, 0.9).rotateX(-Math.PI / 2);
  private spikeGeo = new THREE.ConeGeometry(0.05, 0.45, 6).rotateX(Math.PI / 2).translate(0, 0, 0.22);
  private scratchTex = scratchTexture();
  private corpseMats = new Map<string, THREE.MeshLambertMaterial>();
  private auraMat = { yellow: this.seeThrough(0xffd23a), red: this.seeThrough(0xff2a1a) };
  private alertMat = this.seeThrough(0xff1a10);
  private boxGeo = new THREE.BoxGeometry(0.9, 1.9, 0.9).translate(0, 0.95, 0);
  private lockerMat = { livre: this.seeThrough(0xffd23a, 0.28), aimed: this.seeThrough(0xfff4b0, 0.62), exposto: this.seeThrough(0xff2a1a, 0.5), trancado: this.seeThrough(0x8a8a8a, 0.22), ghost: this.seeThrough(0xfff0e8, 0.7) };
  private lockerBoxes: THREE.Mesh[] = [];
  private ghosts: THREE.Mesh[] = [];
  private scratchMat = new THREE.MeshBasicMaterial({ map: this.scratchTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
  private spikeMat = new THREE.MeshLambertMaterial({ color: 0x5a0d08, emissive: 0x2a0402 });
  private corpses = new Map<string, THREE.Mesh>();
  private auras: THREE.Mesh[] = [];
  private alerts: THREE.Group[] = [];
  private scratches: THREE.InstancedMesh;
  private spikes: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(map: GameMap, private dreamers: string[]) {
    this.scratches = new THREE.InstancedMesh(this.quad, this.scratchMat, MAX_SCRATCH);
    this.scratches.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SCRATCH * 3), 3);
    this.scratches.count = 0; this.scratches.frustumCulled = false;
    // the spikes: a grid on the face of each door's wall cell, pointing at the floor cell in front
    const exits = [map.exit, map.exit2].filter((e) => !!e);
    this.spikes = new THREE.InstancedMesh(this.spikeGeo, this.spikeMat, exits.length * SPIKES_X * SPIKES_Y);
    let k = 0;
    for (const e of exits) {
      const wx = e!.cx + 0.5, wz = e!.cz + 0.5, dx = e!.x - wx, dz = e!.z - wz, n = Math.hypot(dx, dz) || 1;
      const fx = wx + (dx / n) * 0.5, fz = wz + (dz / n) * 0.5, yaw = Math.atan2(dx / n, dz / n), sx = Math.cos(yaw), sz = -Math.sin(yaw);
      for (let i = 0; i < SPIKES_X; i++) for (let j = 0; j < SPIKES_Y; j++) {
        const u = (i + 0.5) / SPIKES_X - 0.5, h = 0.15 + (j + 0.5) * (2.2 / SPIKES_Y);
        this.dummy.position.set(fx + sx * u * 1.1, h, fz + sz * u * 1.1); this.dummy.rotation.set(0, yaw, 0); this.dummy.updateMatrix();
        this.spikes.setMatrixAt(k++, this.dummy.matrix);
      }
    }
    this.spikes.visible = false;
    this.group.add(this.scratches, this.spikes);
  }
  private seeThrough(color: number, opacity = 0.45) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false });
  }

  update(view: { players: SnapPlayer[]; world: WorldState | null; meState: SnapPlayer | null }, mySide: 'sonhador' | 'pesadelo', time: number) {
    const w = view.world;
    // bodies of the fallen (everyone sees them)
    const seen = new Set<string>();
    for (const p of view.players) {
      const c = p.son?.life === 'morto' ? p.son.corpse : null;
      if (!c) continue;
      seen.add(p.id);
      let m = this.corpses.get(p.id);
      if (!m) {
        const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(standInColor(Math.max(0, this.dreamers.indexOf(p.id)))).multiplyScalar(0.6) });
        this.corpseMats.set(p.id, mat);
        m = new THREE.Mesh(this.geo, mat); m.rotation.z = Math.PI / 2; this.group.add(m); this.corpses.set(p.id, m);
      }
      m.position.set(c.x + STAND_IN_H / 2, c.y + 0.28, c.z);
    }
    for (const [id, m] of this.corpses) if (!seen.has(id)) { m.removeFromParent(); this.corpses.delete(id); this.corpseMats.get(id)?.dispose(); this.corpseMats.delete(id); }

    // auras: one mesh each, made as needed
    const auras = aurasFor(view, mySide);
    while (this.auras.length < auras.length) { const m = new THREE.Mesh(this.geo, this.auraMat.yellow); m.renderOrder = 6; this.group.add(m); this.auras.push(m); }
    this.auras.forEach((m, i) => {
      const a = auras[i];
      m.visible = !!a; if (!a) return;
      const pulse = 0.35 + 0.15 * Math.sin(time * 4 + i);
      m.material = a.kind === 'dreamer' ? this.auraMat.red : this.auraMat.yellow;
      (m.material as THREE.MeshBasicMaterial).opacity = pulse;
      m.geometry = a.kind === 'keys' ? this.keyGeo : this.geo;
      m.rotation.set(0, a.kind === 'keys' ? time * 2 : 0, a.kind === 'corpse' ? Math.PI / 2 : 0);
      m.position.set(a.kind === 'corpse' ? a.x + STAND_IN_H / 2 : a.x, a.y + (a.kind === 'keys' ? 0.5 : a.kind === 'corpse' ? 0.28 : 0), a.z);
    });

    // the nightmare's alerts: a red ring and beam where the noise was, fading
    const alerts = mySide === 'pesadelo' && w ? w.alerts : [];
    while (this.alerts.length < alerts.length) {
      const g = new THREE.Group(), ring = new THREE.Mesh(this.ringGeo, this.alertMat), beam = new THREE.Mesh(this.beamGeo, this.alertMat);
      ring.renderOrder = beam.renderOrder = 6; g.add(ring, beam); this.group.add(g); this.alerts.push(g);
    }
    this.alertMat.opacity = 0.6;
    this.alerts.forEach((g, i) => {
      const a = alerts[i]; g.visible = !!a; if (!a) return;
      const k = Math.max(0, 1 - a.t / ALERT_TIME);
      g.position.set(a.x, a.y + 0.05, a.z); g.scale.set(1 + (1 - k) * 1.5, k, 1 + (1 - k) * 1.5);
    });

    // scratch marks: only the nightmares see them; additive, so a darker colour is a fainter mark
    const sc = mySide === 'pesadelo' && w ? scratchList(w).slice(-MAX_SCRATCH) : [];
    sc.forEach((s, i) => {
      this.dummy.position.set(s.x, s.y + 0.02, s.z); this.dummy.rotation.set(0, s.yaw, 0); this.dummy.updateMatrix();
      this.scratches.setMatrixAt(i, this.dummy.matrix);
      this.scratches.setColorAt(i, this.color.setRGB(1, 0.08, 0.04).multiplyScalar(scratchAlpha(s.t)));
    });
    this.scratches.count = sc.length;
    this.scratches.instanceMatrix.needsUpdate = true;
    if (this.scratches.instanceColor) this.scratches.instanceColor.needsUpdate = true;

    this.spikes.visible = !!w?.doors.spikes;
  }

  /** The nightmare's locker view (null: closed): every locker through the walls; an exposed one red, with a pale figure inside. */
  lockers(marks: LockerMark[] | null, time: number) {
    const list = marks ?? [], exposed = list.filter((m) => m.kind === 'exposto');
    while (this.lockerBoxes.length < list.length) { const m = new THREE.Mesh(this.boxGeo, this.lockerMat.livre); m.renderOrder = 7; this.group.add(m); this.lockerBoxes.push(m); }
    while (this.ghosts.length < exposed.length) { const m = new THREE.Mesh(this.geo, this.lockerMat.ghost); m.renderOrder = 8; m.scale.setScalar(0.85); this.group.add(m); this.ghosts.push(m); }
    this.lockerBoxes.forEach((b, i) => {
      const m = list[i]; b.visible = !!m; if (!m) return;
      b.material = m.aimed ? this.lockerMat.aimed : this.lockerMat[m.kind];
      b.position.set(m.x, m.y, m.z); b.scale.setScalar(m.aimed ? 1.08 : 1);
    });
    this.ghosts.forEach((g, i) => { const m = exposed[i]; g.visible = !!m; if (m) g.position.set(m.x, m.y + 0.1, m.z); });
    this.lockerMat.exposto.opacity = 0.4 + 0.2 * Math.sin(time * 5);
  }

  dispose() {
    [this.boxGeo, ...Object.values(this.lockerMat)].forEach((x) => x.dispose());
    [this.geo, this.keyGeo, this.ringGeo, this.beamGeo, this.quad, this.spikeGeo].forEach((g) => g.dispose());
    [this.auraMat.yellow, this.auraMat.red, this.alertMat, this.scratchMat, this.spikeMat, ...this.corpseMats.values()].forEach((m) => m.dispose());
    this.scratchTex.dispose(); this.scratches.dispose(); this.spikes.dispose();
  }
}
