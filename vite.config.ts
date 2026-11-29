import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createMemoryStore, handleSyncRequest } from './functions/_shared/syncRelay.ts'

/**
 * `vite dev` does not run Cloudflare Pages Functions, so serve the same blind relay handler from memory. Mailboxes
 * live only as long as the dev server; production uses the KV namespace bound as KOSH_SYNC_KV (see wrangler.toml).
 */
function devSyncRelay(): Plugin {
  const store = createMemoryStore()
  const readBody = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => resolve(Buffer.concat(chunks)))
      req.on('error', reject)
    })
  return {
    name: 'kosh-dev-sync-relay',
    configureServer(server) {
      server.middlewares.use('/api/sync', async (req, res) => {
        try {
          const method = req.method ?? 'GET'
          const headers = new Headers()
          for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
          const body = method === 'GET' || method === 'DELETE' ? undefined : new Uint8Array(await readBody(req))
          // Connect strips the mount path from req.url; the handler expects the full /api/sync/... path.
          const url = `http://${req.headers.host ?? 'localhost'}/api/sync${req.url ?? ''}`
          const response = await handleSyncRequest(new Request(url, { method, headers, body }), store)
          res.statusCode = response.status
          response.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch {
          res.statusCode = 500
          res.end()
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    devSyncRelay(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        id: 'chitravault',
        name: 'Kosh',
        short_name: 'Kosh',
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
        // Sync calls are plain fetches, but never let the SPA fallback answer an /api path.
        navigateFallbackDenylist: [/^\/api\//],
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
