/**
 * The signalling rooms: the only thing the server knows about a match. It hands out room codes and relays the WebRTC
 * handshake (offer, answer, ICE candidates) between the host and whoever joins. It never sees the game itself.
 * Pure: the WebSocket glue is in server/sinal.ts.
 */
export type SigIn = { t: 'create' } | { t: 'join'; code: string } | { t: 'signal'; to: string; data: unknown } | { t: 'start' } | { t: 'reopen' };
export type SigOut =
  | { t: 'created'; code: string; id: string }
  | { t: 'joined'; code: string; id: string; host: string }
  | { t: 'peer'; id: string }
  | { t: 'signal'; from: string; data: unknown }
  | { t: 'left'; id: string }
  | { t: 'closed' }
  | { t: 'erro'; msg: string };

/** No 0/O nor 1/I: a code read aloud or off a screen is not mistaken. */
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PEERS = 6;

interface Room { code: string; host: string; members: Set<string>; started: boolean }

export class SignalRooms {
  private rooms = new Map<string, Room>();
  private roomOf = new Map<string, Room>();

  constructor(private send: (conn: string, m: SigOut) => void, private rnd: () => number = Math.random) {}

  open(_conn: string) { /* nothing until it creates or joins */ }

  message(conn: string, m: SigIn) {
    switch (m.t) {
      case 'create': {
        this.leave(conn);
        const room: Room = { code: this.newCode(), host: conn, members: new Set([conn]), started: false };
        this.rooms.set(room.code, room); this.roomOf.set(conn, room);
        this.send(conn, { t: 'created', code: room.code, id: conn });
        return;
      }
      case 'join': {
        const room = this.rooms.get(String(m.code ?? '').trim().toUpperCase());
        if (!room) return this.send(conn, { t: 'erro', msg: 'Sala não encontrada' });
        if (room.started) return this.send(conn, { t: 'erro', msg: 'A partida já começou' });
        if (room.members.size >= MAX_PEERS) return this.send(conn, { t: 'erro', msg: 'Sala cheia' });
        this.leave(conn);
        room.members.add(conn); this.roomOf.set(conn, room);
        this.send(conn, { t: 'joined', code: room.code, id: conn, host: room.host });
        this.send(room.host, { t: 'peer', id: conn });
        return;
      }
      case 'signal': {
        const room = this.roomOf.get(conn);
        if (!room || conn === m.to || !room.members.has(m.to)) return;
        this.send(m.to, { t: 'signal', from: conn, data: m.data });
        return;
      }
      case 'start': {
        const room = this.roomOf.get(conn);
        if (room && room.host === conn) room.started = true;
        return;
      }
      case 'reopen': {
        const room = this.roomOf.get(conn);
        if (room && room.host === conn) room.started = false;
        return;
      }
    }
  }

  close(conn: string) { this.leave(conn); }

  private leave(conn: string) {
    const room = this.roomOf.get(conn);
    if (!room) return;
    this.roomOf.delete(conn); room.members.delete(conn);
    if (room.host === conn) {
      this.rooms.delete(room.code);
      for (const m of room.members) { this.roomOf.delete(m); this.send(m, { t: 'closed' }); }
      room.members.clear();
    } else this.send(room.host, { t: 'left', id: conn });
  }

  private newCode(): string {
    for (;;) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(this.rnd() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }
}
