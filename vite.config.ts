import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    optimizeDeps: {
      esbuildOptions: {
        tsconfig: fileURLToPath(new URL('./tsconfig.json', import.meta.url)),
      },
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'RFE Foam Pro',
          short_name: 'RFE Pro',
          description:
            'Mobile estimating, job tracking, and automatic rig inventory reconciliation for spray foam contractors.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#111113',
          background_color: '#111113',
          categories: ['business', 'productivity', 'utilities'],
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
          shortcuts: [
            {
              name: 'New Estimate',
              short_name: 'Estimate',
              description: 'Start a new spray foam job estimate',
              url: '/?action=new_estimate',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Warehouse Stock',
              short_name: 'Inventory',
              description: 'Check open-cell and closed-cell foam sets in stock',
              url: '/?action=warehouse',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
          runtimeCaching: [
            {
              // Never cache BFF auth or API endpoints on Vercel / Express
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')),
              handler: 'NetworkOnly',
            },
            {
              // Never cache live Convex backend calls or WorkOS OAuth endpoints
              urlPattern: ({ url }) =>
                url.hostname.endsWith('.convex.cloud') ||
                url.hostname.endsWith('.convex.site') ||
                url.hostname === 'api.workos.com',
              handler: 'NetworkOnly',
            },
            {
              // Cache local fonts long-term for instant offline startup on iPhone
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && url.pathname.startsWith('/fonts/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'rfe-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              // Runtime-cache landing page preview screenshots on demand without bloating iOS SW install
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && url.pathname.startsWith('/assets/aistudio/'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'rfe-media-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallbackAllowlist: [/^\/$/],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
  };
});
