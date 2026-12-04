import * as THREE from 'three';
import type { GameEvent } from '../../sim/game';
import type { LightFn } from '../builder';
import { rng } from '../../sim/rng';
import type { Textures } from '../textures';
import { bakedInstMat, type Parts } from './parts';
import { PalletsView } from './pallets';
import { LockersView } from './lockers';
import { ContainersView } from './containers';
import type { GameLike } from './anim';

export type { GameLike } from './anim';

/** Everything that changes during play besides the Carniceiro: barricades, his lockers, search containers. */
export class Dynamic {
  readonly group = new THREE.Group();
  readonly pallets: PalletsView;
  readonly lockers: LockersView;
  readonly containers: ContainersView;
  private mats: THREE.Material[];

  constructor(g: GameLike, light: LightFn, tex: Textures) {
    const wood = bakedInstMat({ map: tex.wood }), metal = bakedInstMat({ map: tex.metal }), cabinet = bakedInstMat({ map: tex.metal, color: 0xb9b4a2 });
    const dark = bakedInstMat({ map: tex.wood, color: 0x2a2623 });
    const lock = new THREE.MeshLambertMaterial({ color: 0xc9a23a, emissive: 0x3a2c08 });
    const fog = new THREE.MeshBasicMaterial({ map: tex.smoke, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.mats = [wood, metal, cabinet, dark, lock, fog];
    const crate = bakedInstMat({ map: tex.wood, color: 0x8c7a66 });
    this.mats.push(crate);
    const dust = new THREE.MeshBasicMaterial({ map: tex.smoke, color: 0x8a8070, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    this.mats.push(dust);
    this.pallets = new PalletsView(g, light, { wood, dark: crate, dust });
    // same dents, tilts and rust every match: seeded from the map, not Math.random
    const seeded = (seed: number) => { const R = rng(seed); return () => R.next(); };
    const wear = seeded(7331), worn: LightFn = (x, y, z, nx, ny, nz) => { const [r, gg, b] = light(x, y, z, nx, ny, nz), k = 0.78 + 0.22 * wear(), rust = 0.06 * wear(); return [r * k + rust, gg * k * 0.96, b * k * 0.9]; };
    this.lockers = new LockersView(g, worn, { metal, lock, fog }, seeded(9001));
    this.containers = new ContainersView(g, light, { wood, dark, cabinet }, seeded(9002));
    for (const p of this.allParts()) this.group.add(p.mesh);
  }
  private allParts(): Parts[] { return [...Object.values(this.pallets.parts), ...Object.values(this.lockers.parts), ...Object.values(this.containers.parts)]; }

  onEvent(e: GameEvent) { this.pallets.onEvent(e); this.lockers.onEvent(e); }
  update(dt: number, cam?: THREE.Camera) { this.pallets.update(dt, cam); this.lockers.update(dt, cam); this.containers.update(dt); }
  /** One draw call per kind of part that has any instance. */
  drawCalls(): number { return this.allParts().filter((p) => p.mesh.count > 0).length; }
  dispose() { this.pallets.dispose(); this.lockers.dispose(); this.containers.dispose(); this.mats.forEach((m) => m.dispose()); }
}
