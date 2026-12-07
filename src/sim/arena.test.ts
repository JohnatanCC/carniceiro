import { describe, it, expect } from 'vitest';
import { buildMap, surface } from './map';
import { Nav } from './nav';
import { rng } from './rng';
import { Hands, GRAB_R } from './hands';
import { TwistedPack, type Twisted } from './twisted';
import type { Arena, Target } from './arena';

/** A school with two dreamers and no one else: what the enemies see and what they did. */
function arena(seed = 1) {
  const map = buildMap(seed), nav = new Nav(map);
  const T = (id: string): Target => ({ id, x: -50, y: 0, z: -50, yaw: 0, moving: false, running: false, sneaking: false, vault: null, held: 0, light: false, gun: { reloading: 0, loaded: 2 } });
  const ts = [T('a'), T('b')], events: { type: string; id?: number }[] = [], hits: string[] = [], holds: string[] = [];
  const a: Arena & { ts: Target[] } = {
    map, nav, ts, onShot: null,
    targets: () => ts,
    emit: (type, e = {}) => { events.push({ type, ...e }); },
    noise: () => {},
    hold: (id, secs) => { holds.push(id); ts.find((t) => t.id === id)!.held = secs; },
    damage: (id) => { hits.push(id); },
    playing: () => true,
  };
  return { a, ts, events, hits, holds };
}
/** Puts target t d metres from (x,y,z) on open floor in sight, facing it. */
function near(a: Arena, t: Target, at: { x: number; y: number; z: number }, d: number) {
  for (let k = 0; k < 16; k++) {
    const ang = (k / 16) * Math.PI * 2, x = at.x + Math.sin(ang) * d, z = at.z + Math.cos(ang) * d;
    let ok = true; for (let s = 0; s <= 10; s++) { const f = s / 10; if (surface(a.map, at.x + (x - at.x) * f, at.z + (z - at.z) * f, at.y) === null) ok = false; }
    if (ok && a.nav.los({ x, y: at.y, z }, at)) { Object.assign(t, { x, y: at.y, z, yaw: Math.atan2(x - at.x, z - at.z) }); return; }
  }
  throw new Error('sem lugar livre');
}

describe('a arena: as mãos com vários alvos', () => {
  it('a hand grabs the second dreamer walking past, and lets go when that one is gone', () => {
    const { a, ts, holds } = arena(), hs = new Hands(a, rng(5)), h = hs.list[0];
    for (const o of hs.list) if (o !== h) { o.state = 'gone'; o.t = -1e9; }
    near(a, ts[1], { x: h.spot.x, y: h.spot.level * 3, z: h.spot.z }, GRAB_R - 0.2);
    ts[1].moving = true;
    hs.update(1 / 60);
    expect(holds).toEqual(['b']); expect(h.state).toBe('grab');
    ts.splice(1, 1);
    hs.update(1 / 60);
    expect(h.state).toBe('retract');
  });
});

describe('a arena: os Retorcidos com vários alvos', () => {
  const setup = () => {
    const r = arena(), tp = new TwistedPack(r.a, rng(9)), e = tp.list[0];
    for (const o of tp.list) if (o !== e) { o.state = 'down'; o.t = -1e9; }
    return { ...r, tp, e };
  };
  const run = (tp: TwistedPack, secs: number) => { for (let t = 0; t < secs; t += 1 / 60) tp.update(1 / 60); };
  it('wakes for the dreamer close by and goes after that one', () => {
    const { a, ts, tp, e } = setup();
    near(a, ts[0], e, 3);
    run(tp, 1.2);
    expect(['chase', 'windup', 'lunge']).toContain(e.state);
    expect(e.target).toBe('a');
  });
  it('a dreamer leaving the list is dropped for the other one in sight', () => {
    const { a, ts, tp, e } = setup();
    near(a, ts[0], e, 3); run(tp, 1.2);
    near(a, ts[1], e, 5); ts.splice(0, 1);
    run(tp, 0.6);
    expect(e.target).toBe('b');
  });
  it('the lunge hurts the dreamer it reaches', () => {
    const { a, ts, tp, e, hits } = setup();
    near(a, ts[1], e, 2);
    run(tp, 3);
    expect(hits).toContain('b');
  });
  it('with nobody left it gives up and goes home', () => {
    const { a, ts, tp, e } = setup();
    near(a, ts[0], e, 3); run(tp, 1.2);
    ts.length = 0;
    run(tp, 8);
    expect(['home', 'asleep']).toContain((e as Twisted).state);
  });
});
