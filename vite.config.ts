import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import { isPrivilegedSupabaseKey } from './src/server/productionRuntime';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  for (const [key, value] of Object.entries(env)) {
    if (/SUPABASE/i.test(key) && (isPrivilegedSupabaseKey(value) || (/SECRET|SERVICE_ROLE/i.test(key) && value.trim()))) {
      throw new Error(`Refusing to include a privileged Supabase key in the frontend: ${key}`);
    }
  }
  return {
    base: '/',
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'Logo.png',
          'favicon.svg',
          'og-image.jpg',
          'robots.txt',
          'sitemap.xml',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'JottingLabs Workspace',
          short_name: 'JottingLabs',
          description:
            'Local-first and cloud-synced engineering workspace with Markdown vaults, KaTeX math, diagrams, code execution, and PDF publishing.',
          theme_color: '#020617',
          background_color: '#020617',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          // Versioned static app shell only; no cloud responses or private vaults.
          globPatterns: ['index.html', 'assets/**/*.{js,css,woff,woff2,wasm}', 'manifest.webmanifest', 'pwa-*.png', 'apple-touch-icon.png', 'Logo.png'],
          cleanupOutdatedCaches: true,
          skipWaiting: false,
          clientsClaim: false,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/sdk(?:\/|$)/, /^\/auth\/callback/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'cdn-katex-cache',
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 90 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 15, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom'],
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2020',
      sourcemap: false,
      minify: 'esbuild' as const,
      cssMinify: true,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('commonjsHelpers')) {
              return 'vendor-react';
            }
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('/node_modules/@supabase/')) return 'vendor-supabase';
            if (id.includes('/node_modules/yjs/') || id.includes('/node_modules/lib0/')) {
              return 'vendor-yjs';
            }
            if (id.includes('/node_modules/katex/') || id.includes('/node_modules/rehype-katex/')) {
              return 'vendor-katex';
            }
            if (id.includes('/node_modules/three/')) return 'vendor-three';
            if (id.includes('/node_modules/markmap-lib/') || id.includes('/node_modules/markmap-view/')) {
              return 'vendor-markmap';
            }
            if (id.includes('/node_modules/@monaco-editor/')) return 'vendor-monaco';
            if (id.includes('/node_modules/recharts/')) return 'vendor-recharts';
            if (
              id.includes('/node_modules/jspdf/') ||
              id.includes('/node_modules/html2canvas/') ||
              id.includes('/node_modules/docx/') ||
              id.includes('/node_modules/jszip/')
            ) {
              return 'vendor-export';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true',
      ws: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true' ? undefined : (false as const),
      // Disable file watching unless ENABLE_HMR is explicitly true to avoid proxy reload loops.
      watch: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true' ? {} : null,
    },
  };
});
