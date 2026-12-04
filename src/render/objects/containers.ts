import * as THREE from 'three';
import { H } from '../../sim/map';
import type { LightFn } from '../builder';
import { Parts } from './parts';
import { drawerBodyGeo, drawerGeo, cabinetBodyGeo, cabinetDoorGeo } from './models';
import { drawerTarget, approach, containerFront, type GameLike } from './anim';

const DRAWER_OUT = 0.45, DOOR_OPEN = 1.6;
const _m = new THREE.Matrix4(), _b = new THREE.Matrix4(), _r = new THREE.Matrix4();

interface ContainerState { base: THREE.Matrix4; open: number; shown: number }

/** Search containers: a chest whose top drawer slides out, or a cupboard whose two doors swing apart, as the search goes. */
export class ContainersView {
  readonly parts: { drawerBody: Parts; drawer: Parts; cabinetBody: Parts; doors: Parts };
  private st: ContainerState[] = [];

  constructor(private g: GameLike, light: LightFn, mats: { wood: THREE.Material; dark: THREE.Material; cabinet: THREE.Material }, rnd: () => number = Math.random) {
    const cs = g.map.containers, n = cs.length;
    this.parts = { drawerBody: new Parts(drawerBodyGeo(), mats.wood, n), drawer: new Parts(drawerGeo(), mats.wood, n), cabinetBody: new Parts(cabinetBodyGeo(), mats.cabinet, n), doors: new Parts(cabinetDoorGeo(), mats.cabinet, 2 * n) };
    for (const c of cs) {
      const [dx, dz] = containerFront(g.map, c), x = c.cx + 0.5, z = c.cz + 0.5, y = c.level * H;
      const base = new THREE.Matrix4().makeRotationY(Math.atan2(dx, dz) + (rnd() - 0.5) * 0.03).setPosition(x, y, z);
      const L = light(x + dx * 0.6, y + 0.8, z + dz * 0.6, dx, 0, dz);
      this.st.push({ base, open: 0, shown: -1 });
      if (c.kind === 'gaveta') { this.parts.drawerBody.set(c.id, base); this.parts.drawerBody.light(c.id, L); this.parts.drawer.light(c.id, L); }
      else { this.parts.cabinetBody.set(c.id, base); this.parts.cabinetBody.light(c.id, L); this.parts.doors.light(2 * c.id, L); this.parts.doors.light(2 * c.id + 1, L); }
    }
  }

  openness(id: number): number { return this.st[id].open; }

  update(dt: number) {
    const action = this.g.player.action;
    this.g.map.containers.forEach((c, i) => {
      const s = this.st[i], to = drawerTarget(c, action);
      s.open = approach(s.open, to, dt, to > s.open ? 0.15 : 0.3); // quick to follow the search, shuts in 0.3 s
      if (s.open === s.shown) return; // still: keep the stored matrices
      s.shown = s.open;
      if (c.kind === 'gaveta') {
        this.parts.drawer.set(i, _m.copy(s.base).multiply(_r.makeTranslation(0, 0.59, 0.435 + DRAWER_OUT * s.open)));
      } else {
        const a = DOOR_OPEN * s.open;
        this.parts.doors.set(2 * i, _m.copy(s.base).multiply(_b.makeTranslation(-0.44, 0, 0.45)).multiply(_r.makeRotationY(-a)));
        this.parts.doors.set(2 * i + 1, _m.copy(s.base).multiply(_b.makeTranslation(0.44, 0, 0.45)).multiply(_r.makeRotationY(Math.PI + a)));
      }
    });
    for (const p of Object.values(this.parts)) p.flush();
  }
  dispose() { for (const p of Object.values(this.parts)) p.dispose(); }
}
