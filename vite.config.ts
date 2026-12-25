import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The preview is one page inside a host frame: no icons to fetch, and a description instead.
const previewHtml: Plugin = {
  name: 'preview-html',
  transformIndexHtml: (html) => html.replace(/ *<link rel="(icon|apple-touch-icon)".*\n/g, '').replace('<title>FORGE</title>', `<title>FORGE prototype</title>
    <meta name="claude:search" content="Working prototype of a fitness tracking app, in the spirit of a food diary combined with a gym log. People log meals, water, workouts and body weight, see strength charts and records, and ask a coach about their next session. Dark graphite interface with an aqua accent. Opens with invented sample data and can start empty." />`),
}

// `--mode preview` builds one self-contained HTML file for design review. It has no service worker and no cloud account.
export default defineConfig(({ mode }) => {
  const preview = mode === 'preview'
  return {
    plugins: [
      react(), tailwindcss(),
      ...(preview ? [viteSingleFile(), previewHtml] : []),
      VitePWA({
        disable: preview || mode === 'ios', // the iOS app carries its files inside
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'FORGE', short_name: 'FORGE', description: 'Training, nutrition and strength log', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
          background_color: '#000000', theme_color: '#000000', categories: ['fitness', 'health'],
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        // API traffic is never cached: records live in IndexedDB, not in the service worker.
        workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm,json}'], maximumFileSizeToCacheInBytes: 4_000_000, navigateFallback: '/index.html' },
      }),
    ],
    publicDir: preview ? false : 'public',
    build: { target: 'es2022', outDir: preview ? 'dist-preview' : 'dist', ...(preview ? { assetsInlineLimit: 10_000_000 } : {}) },
  }
})
