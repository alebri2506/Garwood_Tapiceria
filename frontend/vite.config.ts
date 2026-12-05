import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // PWA (skill §2.4): una sola app instalable para el personal (public/manifest-equipo.webmanifest, que enlaza
    // index.html en sus rutas); aquí solo va el service worker que guarda la app para abrirla rápido.
    VitePWA({
      manifest: false,
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: '/index.html',
        // La API y los archivos firmados nunca salen de la caché: siempre van al servidor.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
      },
    }),
  ],
  server: {
    port: 5173,
    // IPv4 explícito: en Windows «localhost» queda solo en ::1 y el `adb reverse` del celular llega por 127.0.0.1.
    // Sigue siendo solo local (no se abre a la red).
    host: '127.0.0.1',
    // En desarrollo, /api va a la API local: mismo origen, sin CORS y con la cookie de refresh.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
