import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { python } from './python.config.js';

const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };
const dropGpu = () => ({
  name: 'drop-unused-gpu-engine',
  generateBundle(_, b) { for (const f in b) if (/asyncify.*\.wasm$/.test(f)) delete b[f]; },
});
// The link relay is a Vercel function. Serve the same code during development.
const relay = () => ({ name: 'media-relay', configureServer: (s) => { s.middlewares.use(async (q, r, next) => (q.url.startsWith('/api/media') ? (await import('./api/media.js')).default(q, r) : next())); } });
export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es', plugins: () => [dropGpu()] },
  server: { headers }, preview: { headers },
  plugins: [dropGpu(), relay(), python(), VitePWA({
    registerType: 'autoUpdate',
    pwaAssets: { image: 'public/icon.svg', preset: 'minimal-2023', includeHtmlHeadLinks: true, overrideManifestIcons: true },
    manifest: { name: 'Pitch Analyzer', short_name: 'Pitch', description: 'See how you sound.', theme_color: '#0c0a3a', background_color: '#0c0a3a', display: 'standalone', start_url: '/',
      share_target: { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } } },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,woff2}'], globIgnores: ['**/brain.worker-*.js', '**/ears-*.js', 'py/**'], navigateFallbackDenylist: [/^\/api\//], maximumFileSizeToCacheInBytes: 3e6,
      // The engine is large, so cache it on first use. Speech models are cached by the library itself.
      runtimeCaching: [{ urlPattern: /\/(assets|py)\/.*\.(wasm|mjs|js|json|zip|whl)$/, handler: 'CacheFirst', options: { cacheName: 'engine', expiration: { maxEntries: 24 }, cacheableResponse: { statuses: [200] } } }],
    },
  })],
});
