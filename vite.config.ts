import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Installable app (PWA): works in the browser on Windows and can be
// "installed" from Chrome on Android to the home screen.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Bookshelf',
        short_name: 'Bookshelf',
        description: 'Upload, read and keep your place in your books.',
        theme_color: '#5b3fd9',
        background_color: '#f5f5f9',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Book files are large and private; they are never cached by the service worker.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Replace old versions as soon as a new one is deployed.
        cleanupOutdatedCaches: true,
        // Always fetch the page itself from the network, so a new version shows on the next visit.
        navigateFallback: null,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
})
