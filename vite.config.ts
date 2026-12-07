import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { attachSignal } from './server/sinal';

/** The multiplayer signalling (room codes, WebRTC handshake) on Vite's own server, at /sinal. */
const signal = (): Plugin => ({
  name: 'carniceiro-sinal',
  configureServer(s) { if (s.httpServer) attachSignal(s.httpServer as never); },
  /** and on `vite preview`, to serve the built game with its rooms (a tunnel to it lets others play) */
  configurePreviewServer(s) { if (s.httpServer) attachSignal(s.httpServer as never); },
});

export default defineConfig({ plugins: [react(), signal()], base: './', build: { chunkSizeWarningLimit: 1500 }, preview: { allowedHosts: ['.trycloudflare.com'] } });
