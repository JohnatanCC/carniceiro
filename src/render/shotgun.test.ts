import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { RELOAD_TIME } from '../sim/game';
import { ShotgunView } from './shotgun';

const G = (loaded = 2, reloading = 0) => ({ loaded, reserve: 10, reloading, cooldown: 0 });

describe('a espingarda nas mãos do sonhador', () => {
  it('shows the dreamer\'s own forearms: the right hand on the grip, the left under the fore-end', () => {
    const s = new ShotgunView('douglas'); s.update(1 / 60, G(), false, false, true);
    const { dir, esq } = s.maos();
    expect(dir).not.toBeNull(); expect(esq).not.toBeNull();
    expect(dir!.x).toBeGreaterThan(esq!.x - 0.005);   // the grip is behind and to the right of the fore-end
    expect(esq!.z).toBeLessThan(dir!.z);              // the left hand is further out along the barrels
  });
  it('without a dreamer (the showcase) it is the gun alone', () => {
    const s = new ShotgunView(); s.update(1 / 60, G(), false, false, true);
    expect(s.maos()).toEqual({ dir: null, esq: null });
  });
  it('the left hand goes down with the barrels when the gun breaks open', () => {
    const s = new ShotgunView('bianca'); s.update(1 / 60, G(), false, false, true);
    const shut = s.maos().esq!.y;
    for (let t = 0; t < 0.5; t += 1 / 60) s.update(1 / 60, G(0, RELOAD_TIME * 0.5), false, false, true);
    expect(s.maos().esq!.y).toBeLessThan(shut - 0.005);
  });
  it('breaking it open throws the spent shells out; a shot leaves smoke at the muzzle', () => {
    const s = new ShotgunView('denis'); s.update(1 / 60, G(0), false, false, true);
    expect(s.cartuchosNoAr()).toBe(0);
    s.update(1 / 60, G(0, RELOAD_TIME), false, false, true);
    expect(s.cartuchosNoAr()).toBe(2);
    for (let t = 0; t < 2; t += 1 / 60) s.update(1 / 60, G(0, Math.max(0, RELOAD_TIME - t)), false, false, true);
    expect(s.cartuchosNoAr()).toBe(0);
    expect(s.fumacaNoAr()).toBe(0);
    s.onShot(); s.update(1 / 60, G(1), false, false, true);
    expect(s.fumacaNoAr()).toBeGreaterThan(0);
  });
  it('the shot kicks the gun back toward the eye and lights the flash', () => {
    const s = new ShotgunView('emy'); s.update(1 / 60, G(), false, false, true);
    s.group.updateMatrixWorld(true); const at = s.maos().dir!.z;
    s.onShot(); s.update(1 / 60, G(1), false, false, true);
    expect(s.maos().dir!.z).toBeGreaterThan(at + 0.005);
    expect(s.clarao()).toBeGreaterThan(0);
    for (let t = 0; t < 0.3; t += 1 / 60) s.update(1 / 60, G(1), false, false, true);
    expect(s.clarao()).toBe(0);
  });
  it('stays inside the body: nothing solid further than 0.3 m ahead of the eye', () => {
    const s = new ShotgunView('douglas'); s.update(1 / 60, G(), false, false, true);
    s.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    s.group.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) box.expandByObject(o); });
    expect(box.min.z).toBeGreaterThan(-0.3);
  });
});
