import { Emitter, HOST_LEFT, type Transport } from './transport';

/**
 * A room in memory, for tests (and anything that wants a room without a network). Delivery is in order and
 * asynchronous (a microtask later), like a real channel; `drop` cuts a guest off as if its tab closed.
 */
export class LocalHub {
  private ends = new Map<string, LocalEnd>();
  private hostId = '';
  private next = 1;

  create(): Transport { const t = new LocalEnd(this, 'h', 'h'); this.hostId = 'h'; this.ends.set('h', t); return t; }
  join(): Transport {
    if (!this.hostId) throw new Error('sem sala');
    const id = `g${this.next++}`, t = new LocalEnd(this, id, this.hostId);
    this.ends.set(id, t);
    queueMicrotask(() => this.ends.get(this.hostId)?.emitPeer(id));
    return t;
  }
  drop(id: string) {
    const t = this.ends.get(id);
    if (!t) return;
    this.ends.delete(id);
    if (id === this.hostId) { for (const o of this.ends.values()) queueMicrotask(() => o.emitClosed(HOST_LEFT)); this.ends.clear(); }
    else queueMicrotask(() => this.ends.get(this.hostId)?.emitLeave(id));
  }
  deliver(from: string, to: string, msg: unknown) {
    // a copy, as a real channel would serialise it
    const copy = JSON.parse(JSON.stringify(msg));
    queueMicrotask(() => this.ends.get(to)?.emitMessage(from, copy));
  }
  peersOf(id: string): string[] { return id === this.hostId ? [...this.ends.keys()].filter((k) => k !== id) : [this.hostId]; }
}

class LocalEnd extends Emitter implements Transport {
  constructor(private hub: LocalHub, readonly id: string, readonly host: string) { super(); }
  send(to: string, msg: unknown) {
    if (this.id !== this.host && to !== this.host) return; // star: guests only reach the host
    this.hub.deliver(this.id, to, msg);
  }
  broadcast(msg: unknown) { for (const p of this.hub.peersOf(this.id)) this.hub.deliver(this.id, p, msg); }
  close() { this.hub.drop(this.id); }
}
