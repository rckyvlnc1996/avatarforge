/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite and Vitest run from the project root.
const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };

// BASE_PATH lets the same build run at "/" (local, custom domain) or
// "/avatarforge/" (GitHub Pages project site).
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // Workbox minifies sw.js with terser worker threads, which never finish on Android
      // (VSCodroid). Minify only on CI (GitHub Actions sets CI=true); the phone build gets a
      // readable, fully working sw.js.
      mode: process.env.CI ? 'production' : 'development',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'AvatarForge',
        short_name: 'AvatarForge',
        description: 'Mobile-first creative studio for Roblox clothing creators.',
        theme_color: '#0e0a1f',
        background_color: '#0e0a1f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
  },
});
