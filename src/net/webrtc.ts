import { Emitter, HOST_LEFT, type Transport } from './transport';
import { connectSignal, signalUrl, type Sig } from './sigClient';

/**
 * WebRTC star: the host keeps one peer connection (one ordered, reliable data channel) per guest. The signalling
 * server only relays the handshake; game messages go browser to browser.
 */
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const JOIN_TIMEOUT = 15000;
/** a connection 'disconnected' this long is taken as gone ('failed' can take half a minute) */
const DISCONNECT_GRACE = 5000;

/** Calls `gone` when the connection fails or closes, or stays disconnected for DISCONNECT_GRACE. */
function watchGone(pc: RTCPeerConnection, gone: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (timer) { clearTimeout(timer); timer = null; }
    if (st === 'failed' || st === 'closed') gone();
    else if (st === 'disconnected') timer = setTimeout(() => { if (pc.connectionState === 'disconnected') gone(); }, DISCONNECT_GRACE);
  };
}

type Hs = { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

/** One side of a peer connection, applying ICE candidates only once the remote description is set. */
class Link {
  pc = new RTCPeerConnection(ICE);
  dc: RTCDataChannel | null = null;
  private pending: RTCIceCandidateInit[] = [];
  constructor(private signal: (d: Hs) => void) {
    this.pc.onicecandidate = (e) => { if (e.candidate) this.signal({ candidate: e.candidate.toJSON() }); };
  }
  async handle(d: Hs) {
    if (d.sdp) {
      await this.pc.setRemoteDescription(d.sdp);
      for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
      if (d.sdp.type === 'offer') { await this.pc.setLocalDescription(await this.pc.createAnswer()); this.signal({ sdp: this.pc.localDescription!.toJSON() }); }
    } else if (d.candidate) {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.candidate).catch(() => {}); else this.pending.push(d.candidate);
    }
  }
  close() { try { this.dc?.close(); } catch { /* already */ } this.pc.close(); }
}

class HostT extends Emitter implements Transport {
  readonly host: string;
  private links = new Map<string, Link>();
  constructor(readonly id: string, private sig: Sig) {
    super(); this.host = id;
    sig.on((m) => {
      if (m.t === 'peer') this.connect(m.id);
      else if (m.t === 'signal') void this.links.get(m.from)?.handle(m.data as Hs);
      // a guest keeps its signalling socket open while it plays, so that socket closing means its tab is gone:
      // the quickest sign there is (the peer connection itself takes seconds to notice)
      else if (m.t === 'left') this.drop(m.id);
    });
  }
  private async connect(peer: string) {
    const link = new Link((d) => this.sig.send({ t: 'signal', to: peer, data: d }));
    this.links.set(peer, link);
    const dc = link.pc.createDataChannel('jogo', { ordered: true });
    link.dc = dc;
    dc.onopen = () => this.emitPeer(peer);
    dc.onmessage = (e) => { try { this.emitMessage(peer, JSON.parse(String(e.data))); } catch { /* bad packet */ } };
    dc.onclose = () => this.drop(peer);
    watchGone(link.pc, () => this.drop(peer));
    await link.pc.setLocalDescription(await link.pc.createOffer());
    this.sig.send({ t: 'signal', to: peer, data: { sdp: link.pc.localDescription!.toJSON() } });
  }
  private drop(peer: string) {
    const l = this.links.get(peer);
    if (!l) return;
    this.links.delete(peer); l.close(); this.emitLeave(peer);
  }
  send(to: string, msg: unknown) { const dc = this.links.get(to)?.dc; if (dc?.readyState === 'open') dc.send(JSON.stringify(msg)); }
  broadcast(msg: unknown) { const s = JSON.stringify(msg); for (const l of this.links.values()) if (l.dc?.readyState === 'open') l.dc.send(s); }
  /** The match started: nobody else may join by the code. */
  lock() { this.sig.send({ t: 'start' }); }
  /** Back in the room after a match: the code lets people in again. */
  unlock() { this.sig.send({ t: 'reopen' }); }
  close() { for (const l of this.links.values()) l.close(); this.links.clear(); this.sig.close(); this.emitClosed('fechada'); }
}

class GuestT extends Emitter implements Transport {
  link: Link;
  constructor(readonly id: string, readonly host: string, private sig: Sig) {
    super();
    this.link = new Link((d) => sig.send({ t: 'signal', to: host, data: d }));
    sig.on((m) => {
      if (m.t === 'signal' && m.from === host) void this.link.handle(m.data as Hs);
      else if (m.t === 'closed') this.end();
    });
    this.link.pc.ondatachannel = (e) => {
      const dc = e.channel; this.link.dc = dc;
      dc.onmessage = (ev) => { try { this.emitMessage(host, JSON.parse(String(ev.data))); } catch { /* bad packet */ } };
      dc.onclose = () => this.end();
    };
    watchGone(this.link.pc, () => this.end());
  }
  private end() { this.emitClosed(HOST_LEFT); this.link.close(); this.sig.close(); }
  send(_to: string, msg: unknown) { const dc = this.link.dc; if (dc?.readyState === 'open') dc.send(JSON.stringify(msg)); }
  broadcast(msg: unknown) { this.send(this.host, msg); }
  close() { this.link.close(); this.sig.close(); }
}

/** Opens a room: the code to pass on, and the host's transport (guests arrive through onPeer). */
export async function createRoom(url = signalUrl()): Promise<{ code: string; t: Transport & { lock(): void } }> {
  const sig = await connectSignal(url);
  return new Promise((resolve, reject) => {
    sig.on((m) => {
      if (m.t === 'created') resolve({ code: m.code, t: new HostT(m.id, sig) });
      else if (m.t === 'erro') { sig.close(); reject(new Error(m.msg)); }
    });
    sig.send({ t: 'create' });
  });
}

/** Joins a room by its code; resolves once the data channel to the host is open. */
export async function joinRoom(code: string, url = signalUrl()): Promise<Transport> {
  const sig = await connectSignal(url);
  return new Promise((resolve, reject) => {
    let t: GuestT | null = null;
    const timer = setTimeout(() => { t?.close(); sig.close(); reject(new Error('Não deu para conectar ao anfitrião')); }, JOIN_TIMEOUT);
    sig.on((m) => {
      if (m.t === 'erro') { clearTimeout(timer); sig.close(); reject(new Error(m.msg)); }
      else if (m.t === 'joined' && !t) {
        const g = new GuestT(m.id, m.host, sig); t = g;
        const wait = setInterval(() => { if (g.link.dc?.readyState === 'open') { clearInterval(wait); clearTimeout(timer); resolve(g); } }, 30);
      }
    });
    sig.send({ t: 'join', code });
  });
}
