/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite and Vitest run from the project root.
const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };

// BASE_PATH lets the same build run at "/" (local, custom domain) or
// "/avatarforge/" (GitHub Pages project site).
const base = process.env.BASE_PATH ?? '/';

/**
 * Content Security Policy as a <meta> tag (GitHub Pages can't send headers). Added to production builds only:
 * the dev server needs inline scripts. Network access is limited to this site and the configured Supabase project.
 */
function contentSecurityPolicy(): Plugin {
  let connect = "'self' blob: data:";
  return {
    name: 'avatarforge-csp',
    apply: 'build',
    configResolved(config) {
      const env = loadEnv(config.mode, process.cwd(), 'VITE_');
      const supabase = (process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').trim();
      try {
        if (supabase) connect += ` ${new URL(supabase).origin}`;
      } catch {
        // Invalid URL: the app runs in local mode anyway.
      }
    },
    transformIndexHtml(html) {
      const policy = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        `connect-src ${connect}`,
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    contentSecurityPolicy(),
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
    // The only chunk over Vite's 500 kB default is Three.js (~560 kB, ~140 kB gzipped), which loads on demand
    // when a 3D preview or avatar picture is first needed — never at startup. Anything else this big is a regression.
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
  },
});
