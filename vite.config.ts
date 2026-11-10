import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        id: 'kosh-preview',
        name: 'Kosh (Preview)',
        short_name: 'Kosh (Preview)',
        description: '100% offline, air-gapped sovereign household ledger and continuity vault.',
        // Amber-tinted so the preview's status bar / splash differs from the production install.
        theme_color: '#2a1d06',
        background_color: '#0A0C10',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/maskable-icon-512x512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Take over immediately so a phone never keeps serving a stale cached bundle.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // The OCR engine (WASM + model, ~11MB) is far too big to precache for every install. It is fetched from
        // this origin the first time a card is scanned, then kept by the runtime cache so scanning works offline.
        globIgnores: ['tesseract/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/tesseract/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'kosh-ocr-engine',
              expiration: { maxEntries: 8 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    host: true, // Listens on all local IP addresses
    allowedHosts: true, // Allows requests from localtunnel or cloudflare tunnel
  },
})
