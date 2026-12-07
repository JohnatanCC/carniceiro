import { describe, it, expect } from 'vitest';
import { LocalHub } from './local';
import type { Transport } from './transport';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const inbox = (t: Transport) => { const got: [string, unknown][] = []; t.onMessage((f, m) => got.push([f, m])); return got; };

describe('LocalHub', () => {
  it('the host hears a guest arrive; messages keep their order', async () => {
    const hub = new LocalHub(), h = hub.create(), peers: string[] = [];
    h.onPeer((id) => peers.push(id));
    const g = hub.join(), got = inbox(h);
    await flush();
    expect(peers).toEqual([g.id]); expect(g.host).toBe(h.id); expect(h.host).toBe(h.id);
    for (let i = 0; i < 5; i++) g.send(h.id, i);
    await flush();
    expect(got).toEqual([0, 1, 2, 3, 4].map((i) => [g.id, i]));
  });
  it('broadcast from the host reaches every guest, not itself; guests only reach the host', async () => {
    const hub = new LocalHub(), h = hub.create(), a = hub.join(), b = hub.join();
    const gh = inbox(h), ga = inbox(a), gb = inbox(b);
    h.broadcast('oi');
    a.send(b.id, 'psiu'); a.broadcast('para o anfitrião');
    await flush();
    expect(ga).toEqual([[h.id, 'oi']]); expect(gb).toEqual([[h.id, 'oi']]);
    expect(gh).toEqual([[a.id, 'para o anfitrião']]);
  });
  it('a guest dropping is a leave for the host; the host closing ends it for all', async () => {
    const hub = new LocalHub(), h = hub.create(), a = hub.join(), b = hub.join();
    const left: string[] = [], why: string[] = [];
    h.onLeave((id) => left.push(id)); b.onClosed((w) => why.push(w));
    await flush();
    hub.drop(a.id); await flush();
    expect(left).toEqual([a.id]);
    h.close(); await flush();
    expect(why).toEqual(['O anfitrião saiu']);
  });
});
