import type { SigIn, SigOut } from './signal/rooms';

/** The signalling socket of this page: /sinal on the page's own server. */
export const signalUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sinal`;

export interface Sig { send(m: SigIn): void; on(fn: (m: SigOut) => void): void; close(): void }

export function connectSignal(url = signalUrl()): Promise<Sig> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url), fns: ((m: SigOut) => void)[] = [];
    ws.onmessage = (e) => { let m: SigOut; try { m = JSON.parse(String(e.data)); } catch { return; } fns.forEach((f) => f(m)); };
    ws.onerror = () => reject(new Error('Sem conexão com o servidor de salas'));
    ws.onopen = () => resolve({
      send: (m) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); },
      on: (f) => { fns.push(f); },
      close: () => ws.close(),
    });
  });
}
