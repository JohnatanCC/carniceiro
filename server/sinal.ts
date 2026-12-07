/**
 * WebSocket glue for the signalling rooms (src/net/signal/rooms.ts). In development it rides on Vite's own server at
 * /sinal (vite.config.ts); run alone (`npx vite-node server/sinal.ts`) it listens on port 8787 for a deploy later.
 * Outside src/: not type-checked by tsc (no Node types in this project); keep it small.
 */
import { createServer, type Server, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { SignalRooms, type SigIn, type SigOut } from '../src/net/signal/rooms';

export function attachSignal(server: Server, path = '/sinal') {
  const wss = new WebSocketServer({ noServer: true });
  const conns = new Map<string, WebSocket>();
  const rooms = new SignalRooms((id: string, m: SigOut) => { const ws = conns.get(id); if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); });
  let next = 1;
  server.on('upgrade', (req: IncomingMessage, socket: any, head: any) => {
    if (!req.url || new URL(req.url, 'http://x').pathname !== path) return; // Vite's own HMR socket uses another path
    wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      const id = `c${next++}`;
      conns.set(id, ws); rooms.open(id);
      ws.on('message', (raw: unknown) => {
        let m: SigIn;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (m && typeof m === 'object' && typeof (m as { t?: unknown }).t === 'string') rooms.message(id, m);
      });
      ws.on('close', () => { rooms.close(id); conns.delete(id); });
    });
  });
  return wss;
}

// run alone
const isMain = typeof process !== 'undefined' && process.argv[1] && /sinal\.ts$/.test(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT) || 8787;
  const http = createServer((_req, res) => { res.writeHead(200); res.end('sinal ok'); });
  attachSignal(http);
  http.listen(port, () => console.log(`sinal em ws://localhost:${port}/sinal`));
}
