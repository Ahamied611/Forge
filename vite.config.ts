import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `--mode preview` builds one self-contained HTML file for design review. It has no service worker and no cloud account.
export default defineConfig(({ mode }) => {
  const preview = mode === 'preview'
  return {
    plugins: [
      react(), tailwindcss(),
      preview ? viteSingleFile() : VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'FORGE', short_name: 'FORGE', description: 'Training, nutrition and strength log', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
          background_color: '#0f1011', theme_color: '#0f1011', categories: ['fitness', 'health'],
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        // API traffic is never cached: records live in IndexedDB, not in the service worker.
        workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'], maximumFileSizeToCacheInBytes: 4_000_000, navigateFallback: '/index.html' },
      }),
    ],
    build: { target: 'es2022', outDir: preview ? 'dist-preview' : 'dist', ...(preview ? { assetsInlineLimit: 10_000_000 } : {}) },
  }
})
