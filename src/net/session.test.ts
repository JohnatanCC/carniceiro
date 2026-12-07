import { describe, it, expect } from 'vitest';
import { LocalHub } from './local';
import { Session } from './session';
import { HOST_LEFT } from './transport';
import { WRONG_VERSION } from './protocol';
import { noInput, type Input } from '../sim/game';
import { SIM_DT } from '../sim/match';
import { lane } from '../sim/testLane';
import { idx, B_PALLET } from '../sim/map';
import { canStand } from '../sim/body';
import { RESULT_TIME } from '../sim/mrules';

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
    // two dreamers: the dynamic size is médio, on the host and on every guest
    for (const s of ss) expect(s.size).toBe('medio');
    expect(h.match!.size).toBe('medio');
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
    const { hub, h, g2 } = await inMatch();
    hub.drop('g1');
    await play([h, g2], 0.3);
    expect(h.view().others.has('g1')).toBe(false);
    expect(g2.view().others.has('g1')).toBe(false);
    expect(h.phase).toBe('partida'); expect(g2.phase).toBe('partida');
    expect(h.room?.members.map((m) => m.id)).toEqual(['h', 'g2']);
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

describe('Session: a partida em rede', () => {
  it('the host picks the Pesadelo in the room: host and guests play it, with the same dead lights', async () => {
    const r = await room3();
    r.h.setSettings({ dificuldade: 'pesadelo' }); await settle(); await settle();
    for (const s of r.ss) expect(s.room?.settings.dificuldade).toBe('pesadelo');
    r.g2.toggleSide(); await settle(); await settle();
    for (const s of r.ss) s.setReady(true);
    await settle(); await settle();
    await play(r.ss, 3.2);
    expect(r.h.match!.dificuldade).toBe('pesadelo');
    const on = (s: Session) => s.map!.lamps.map((l) => l.power > 0);
    expect(on(r.h).filter(Boolean).length).toBeLessThan(r.h.map!.lamps.length / 2);
    for (const g of [r.g1, r.g2]) expect(on(g)).toEqual(on(r.h));
  });
  it('the host plays alone against a nightmare bot: the bot is ready, the match starts and the bot moves', async () => {
    const hub = new LocalHub();
    const h = Session.host(hub.create(), 'B0T1', 'Ana');
    await settle();
    h.addBot('pesadelo');
    const bot = h.room!.members.find((m) => m.bot)!;
    expect(bot.name).toMatch(/BOT/); expect(bot.ready).toBe(true);
    h.botKind(bot.id);
    expect(h.room!.members.find((m) => m.bot)!.kind).toBe('zelador');
    h.setReady(true);
    await play([h], 3.2);
    expect(h.phase).toBe('partida');
    const p = h.match!.players.get(bot.id)!, x0 = p.body.x, z0 = p.body.z;
    await play([h], 4);
    expect(Math.hypot(p.body.x - x0, p.body.z - z0)).toBeGreaterThan(1);
  });
  it('the host hunts a dreamer bot: the bot walks off on its own', async () => {
    const hub = new LocalHub();
    const h = Session.host(hub.create(), 'B0T2', 'Ana');
    await settle();
    h.toggleSide(); h.addBot('sonhador');
    const bot = h.room!.members.find((m) => m.bot)!;
    expect(bot.side).toBe('sonhador');
    h.setReady(true);
    await play([h], 3.2);
    expect(h.phase).toBe('partida');
    const p = h.match!.players.get(bot.id)!, x0 = p.body.x, z0 = p.body.z;
    await play([h], 4);
    expect(Math.hypot(p.body.x - x0, p.body.z - z0)).toBeGreaterThan(1);
  });
  it('only the host adds or removes bots', async () => {
    const { h, g1 } = await room3();
    g1.addBot('pesadelo'); await settle(); await settle();
    expect(h.room!.members.some((m) => m.bot)).toBe(false);
    h.addBot('pesadelo'); await settle(); await settle();
    const id = h.room!.members.find((m) => m.bot)!.id;
    expect(g1.room!.members.some((m) => m.id === id)).toBe(true);
    h.removeBot(id); await settle(); await settle();
    expect(g1.room!.members.some((m) => m.bot)).toBe(false);
  });
  it("guest map follows the host's pallets", async () => {
    const { h, g1, ss } = await inMatch();
    const pl = h.match!.map.pallets.find((x) => x.level === 0)!;
    h.match!.dropPallet(pl);
    await play(ss, 0.2);
    const gp = g1.map!.pallets[pl.id];
    expect(gp.state).toBe('down');
    for (const [cx, cz] of gp.cells) expect(g1.map!.block[0][idx(cx, cz)]).toBe(B_PALLET);
    // the guest's own prediction walks on that same map
    const b = { ...g1.predictor!.body, y: 0 };
    expect(canStand(g1.map!, b, gp.cells[0][0] + 0.5, gp.cells[0][1] + 0.5)).toBe(false);
  });
  it('events reach the guest once, in order', async () => {
    const { h, g1, ss } = await inMatch();
    g1.takeEvents(); h.takeEvents();
    h.match!.emit('um'); h.match!.emit('dois');
    await play(ss, 0.2);
    const mine = (s: Session) => s.takeEvents().map((e) => e.type).filter((t) => t === 'um' || t === 'dois');
    expect(mine(g1)).toEqual(['um', 'dois']);
    expect(mine(h)).toEqual(['um', 'dois']);
    await play(ss, 0.2);
    expect(mine(g1)).toEqual([]);
  });
  it('after the result both sides show it, then return to the room with nobody ready', async () => {
    const { h, g1, g2 } = await inMatch();
    let reopened = 0; (h as unknown as { t: { unlock?: () => void } }).t.unlock = () => reopened++;
    g2.leave();
    await play([h, g1], 0.3);
    // who left stays in the match's roster, by name, for the HUD and the result
    for (const s of [h, g1]) expect(s.roster.map((m) => m.name)).toEqual(['Ana', 'Bia', 'Caio']);
    for (const s of [h, g1]) { expect(s.phase).toBe('resultado'); expect(s.view().world?.result?.dreamers.map((d) => d.outcome)).toEqual(['fugiu', 'fugiu']); }
    await play([h, g1], RESULT_TIME + 0.3);
    for (const s of [h, g1]) { expect(s.phase).toBe('sala'); expect(s.room?.members.every((m) => !m.ready)).toBe(true); }
    expect(h.match).toBeNull();
    expect(reopened).toBe(1);
  });
  it('a hello with version 1 is refused', async () => {
    const hub = new LocalHub();
    Session.host(hub.create(), 'K7Q2', 'Ana');
    const g = Session.guest(hub.join(), 'Bia', 1);
    await settle(); await settle();
    expect(g.error).toBe(WRONG_VERSION);
  });
  it('the own state (life, keys) comes from the host', async () => {
    const { h, g1, ss } = await inMatch();
    h.match!.players.get('g1')!.son!.inv.keys = 2;
    await play(ss, 0.2);
    expect(g1.view().meState?.son?.keys).toBe(2);
    expect(h.view().players.find((p) => p.id === 'g1')?.son?.keys).toBe(2);
  });
});
