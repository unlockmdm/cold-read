import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  // "/" locally and on a server; "/cold-read/" for the GitHub Pages build (set by the workflow).
  base: process.env.VITE_BASE || '/',
  // HTTPS with a self-signed certificate: phones only allow camera access on
  // secure pages, and the card camera page is opened from the phone over Wi-Fi.
  plugins: [react(), basicSsl()],
  // Serve ../assets (images/, audio/) as static files, so the art is not copied.
  // An asset at cold-read/assets/images/x.png is available at /images/x.png.
  publicDir: '../assets',
  server: {
    port: 5173,
    // Listen on the local network too, so the phone can open the card camera page.
    host: true,
    // Allow requests that arrive through an ngrok tunnel (npm run tunnel).
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.dev', '.ngrok.io'],
    // The backend (cold-read/server) runs on 8787; /api and its WebSocket go there.
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), phone: resolve(__dirname, 'phone.html') },
    },
  },
  test: { environment: 'node' },
});
