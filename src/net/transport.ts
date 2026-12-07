/**
 * How the browsers of a room talk: a star around the host. On the host, `send` reaches one guest and `broadcast` all of
 * them; on a guest, both reach only the host. Swapping the host's browser for a server later is swapping this piece.
 */
export interface Transport {
  readonly id: string;
  readonly host: string;
  send(to: string, msg: unknown): void;
  broadcast(msg: unknown): void;
  onMessage(fn: (from: string, msg: unknown) => void): void;
  /** host only: a guest connected */
  onPeer(fn: (id: string) => void): void;
  /** host only: a guest went away */
  onLeave(fn: (id: string) => void): void;
  /** guests: the room is gone (the host left, or the connection died) */
  onClosed(fn: (why: string) => void): void;
  /** host: the match started, the code stops letting people in */
  lock?(): void;
  /** host: back in the room after a match, the code lets people in again */
  unlock?(): void;
  close(): void;
}

export const HOST_LEFT = 'O anfitrião saiu';

/** Listener lists shared by the transports. */
export class Emitter {
  private msg: ((from: string, m: unknown) => void)[] = [];
  private peer: ((id: string) => void)[] = [];
  private leave: ((id: string) => void)[] = [];
  private closed: ((why: string) => void)[] = [];
  private ended = false;
  onMessage(fn: (from: string, msg: unknown) => void) { this.msg.push(fn); }
  onPeer(fn: (id: string) => void) { this.peer.push(fn); }
  onLeave(fn: (id: string) => void) { this.leave.push(fn); }
  onClosed(fn: (why: string) => void) { this.closed.push(fn); }
  emitMessage(from: string, m: unknown) { if (!this.ended) this.msg.forEach((f) => f(from, m)); }
  emitPeer(id: string) { if (!this.ended) this.peer.forEach((f) => f(id)); }
  emitLeave(id: string) { if (!this.ended) this.leave.forEach((f) => f(id)); }
  emitClosed(why: string) { if (this.ended) return; this.ended = true; this.closed.forEach((f) => f(why)); }
}
