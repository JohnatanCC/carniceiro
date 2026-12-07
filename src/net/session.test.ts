import { describe, it, expect } from 'vitest';
import { LocalHub } from './local';
import { Session } from './session';
import { HOST_LEFT } from './transport';
import { WRONG_VERSION } from './protocol';
import { noInput, type Input } from '../sim/game';
import { SIM_DT } from '../sim/match';
import { lane } from '../sim/testLane';

/** lets every queued message through (setImmediate runs after all microtasks) */
const { setImmediate } = globalThis as unknown as { setImmediate: (f: () => void) => void };
const settle = () => new Promise<void>((r) => setImmediate(r));
/** advance every session by `secs` in 1/60 frames, letting messages through after each frame */
async function play(ss: Session[], secs: number, input?: (s: Session) => Input | undefined) {
  for (let k = 0; k < Math.round(secs / SIM_DT); k++) {
    for (const s of ss) { const i = input?.(s); if (i && s.phase === 'partida') s.localInput(i); s.advance(SIM_DT); }
    await settle();
  }
}
async function room3() {
  const hub = new LocalHub();
  const h = Session.host(hub.create(), 'K7Q2', 'Ana');
  const g1 = Session.guest(hub.join(), 'Bia');
  const g2 = Session.guest(hub.join(), 'Caio');
  await settle(); await settle();
  return { hub, h, g1, g2, ss: [h, g1, g2] };
}
async function inMatch() {
  const r = await room3();
  r.g2.toggleSide(); await settle(); await settle();
  for (const s of r.ss) s.setReady(true);
  await settle(); await settle();
  await play(r.ss, 3.2);
  return r;
}

describe('Session', () => {
  it('the room reaches all three alike; a side change shows everywhere; all ready → 3 s → the match, same seed', async () => {
    const { h, g1, g2, ss } = await room3();
    for (const s of ss) expect(s.room?.members.map((m) => m.name)).toEqual(['Ana', 'Bia', 'Caio']);
    g2.toggleSide(); await settle(); await settle();
    for (const s of ss) expect(s.room?.members.find((m) => m.name === 'Caio')?.side).toBe('pesadelo');
    for (const s of ss) s.setReady(true);
    await settle(); await settle();
    await play(ss, 2.5);
    for (const s of ss) expect(s.phase).toBe('sala');
    expect(g1.room?.countdown).not.toBeNull();
    await play(ss, 0.7);
    for (const s of ss) expect(s.phase).toBe('partida');
    expect(g1.seed).toBe(h.seed); expect(g2.seed).toBe(h.seed);
    expect(g1.myId).toBe('g1');
  });
  it('a guest walks 1 s forward: ~2.9 m in the host view and in the other guest view', async () => {
    const { h, g1, g2, ss } = await inMatch();
    // put g1 on a free lane, on the host and in its own prediction
    const at = lane(h.match!.map);
    for (const b of [h.match!.players.get('g1')!.body, g1.predictor!.body]) { b.x = at.x; b.z = at.z; b.y = 0; b.yaw = 0; }
    await play(ss, 1, (s) => (s === g1 ? { ...noInput(), mz: 1 } : noInput()));
    await play(ss, 0.5, () => noInput());
    const hz = h.view().others.get('g1')!.z, gz = g2.view().others.get('g1')!.z;
    expect(at.z - hz).toBeGreaterThan(2.6); expect(at.z - hz).toBeLessThan(3.0);
    expect(gz).toBeCloseTo(hz, 3);
    expect(g1.view().me.z).toBeCloseTo(hz, 3);
  });
  it('a guest dropping leaves the others views and the match goes on', async () => {
    const { hub, h, g1 } = await inMatch();
    hub.drop('g2');
    await play([h, g1], 0.3);
    expect(h.view().others.has('g2')).toBe(false);
    expect(g1.view().others.has('g2')).toBe(false);
    expect(h.phase).toBe('partida'); expect(g1.phase).toBe('partida');
    expect(h.room?.members.map((m) => m.id)).toEqual(['h', 'g1']);
  });
  it('the host dropping ends it for the guests', async () => {
    const { hub, g1, g2 } = await inMatch();
    hub.drop('h');
    await settle();
    for (const g of [g1, g2]) { expect(g.phase).toBe('fim'); expect(g.error).toBe(HOST_LEFT); }
  });
  it('a hello from another version gets the error and stays out of the room', async () => {
    const hub = new LocalHub();
    const h = Session.host(hub.create(), 'K7Q2', 'Ana');
    const g = Session.guest(hub.join(), 'Bia', 999);
    await settle(); await settle();
    expect(g.error).toBe(WRONG_VERSION);
    expect(g.phase).toBe('fim');
    expect(h.room?.members).toHaveLength(1);
  });
  it('the own body is drawn between fixed steps, not only on them', async () => {
    const { h } = await inMatch();
    const at = lane(h.match!.map), b = h.match!.players.get('h')!.body;
    b.x = at.x; b.z = at.z; b.yaw = 0;
    h.localInput({ ...noInput(), mz: 1 });
    for (let k = 0; k < 10; k++) h.advance(SIM_DT);
    const z1 = h.view().me.z;
    h.advance(SIM_DT / 2);
    const z2 = h.view().me.z;
    expect(z1 - z2).toBeGreaterThan(0.01);
    expect(z1 - z2).toBeLessThan(2.9 * SIM_DT * 0.9);
  });
  it('release() stops the held movement (tab switched away while a key was down)', async () => {
    const { h } = await inMatch();
    const at = lane(h.match!.map), b = h.match!.players.get('h')!.body;
    b.x = at.x; b.z = at.z; b.yaw = 0;
    h.localInput({ ...noInput(), mz: 1 });
    h.advance(SIM_DT * 3);
    h.release();
    const z = b.z;
    h.advance(SIM_DT * 10);
    expect(b.z).toBe(z);
  });
  it('a refusal counts once; later changes by others do not bring it back', async () => {
    const { h, g1, g2 } = await room3();
    g1.toggleSide(); g2.toggleSide(); await settle(); await settle();
    h.toggleSide();
    expect(h.error).toBe('Já há 2 pesadelos');
    const n = h.errorSeq;
    expect(n).toBeGreaterThan(0);
    g1.setReady(true); await settle(); await settle();
    expect(h.errorSeq).toBe(n);
  });
  it('a change that came before anyone listened is told to the first listener', async () => {
    const hub = new LocalHub();
    Session.host(hub.create(), 'K7Q2', 'Ana');
    const g = Session.guest(hub.join(), 'Bia', 999);
    await settle(); await settle();
    let told = 0;
    g.onChange(() => told++);
    await settle();
    expect(told).toBe(1);
  });
});
