import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
const dropGpu = () => ({
  name: 'drop-unused-gpu-engine',
  generateBundle(_, b) { for (const f in b) if (/asyncify.*\.wasm$/.test(f)) delete b[f]; },
});
export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es', plugins: () => [dropGpu()] },
  server: { headers }, preview: { headers },
  plugins: [dropGpu(), VitePWA({
    registerType: 'autoUpdate',
    pwaAssets: { image: 'public/icon.svg', preset: 'minimal-2023', includeHtmlHeadLinks: true, overrideManifestIcons: true },
    manifest: { name: 'Pitch Analyzer', short_name: 'Pitch', description: 'See how your pitch sounds.', theme_color: '#1f3fe0', background_color: '#1f3fe0', display: 'standalone', start_url: '/' },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,woff2}'], globIgnores: ['**/work-*.js'], maximumFileSizeToCacheInBytes: 3e6,
      // The engine is large, so cache it on first use. Speech models are cached by the library itself.
      runtimeCaching: [{ urlPattern: /\/assets\/.*\.(wasm|mjs|js)$/, handler: 'CacheFirst', options: { cacheName: 'engine', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [200] } } }],
    },
  })],
});
