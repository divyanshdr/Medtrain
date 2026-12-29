import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    build: {
      rollupOptions: {
        input: path.resolve(__dirname, 'app.html'),
      },
    },
    plugins: [
      // Serves app.html at / and /index.html during Vite dev so repo root index.html
      // can stay a ready-to-serve compiled bundle for GitHub Pages (main -> / root).
      {
        name: 'serve-app-html-in-dev',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const rawUrl = req.url ?? '';
            const cleanPath = rawUrl.split('?')[0];
            if (cleanPath !== '/' && cleanPath !== '/index.html') {
              next();
              return;
            }
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              next();
              return;
            }
            try {
              const appHtmlPath = path.resolve(__dirname, 'app.html');
              const rawHtml = fs.readFileSync(appHtmlPath, 'utf-8');
              const transformed = await server.transformIndexHtml(rawUrl || '/', rawHtml);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(req.method === 'HEAD' ? undefined : transformed);
            } catch (err) {
              next(err);
            }
          });
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          id: './',
          name: 'MedDeck Offline',
          short_name: 'MedDeck',
          description: 'Offline-first MCQ question bank reader for compiled JSON and image bundles.',
          theme_color: '#F2F2F7',
          background_color: '#F2F2F7',
          display: 'standalone',
          start_url: './',
          scope: './',
          orientation: 'any',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: 'index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Rename emitted app.html -> index.html before workbox scans dist/
      {
        name: 'rename-app-html-to-index',
        apply: 'build',
        generateBundle(_options, bundle) {
          const entry = bundle['app.html'];
          if (entry) {
            entry.fileName = 'index.html';
            bundle['index.html'] = entry;
            delete bundle['app.html'];
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Mirrors dist/ into both docs/ and repo root so GitHub Pages works
      // directly from main whether Folder is set to / (root) or /docs.
      {
        name: 'sync-dist-for-gh-pages',
        apply: 'build',
        closeBundle: {
          order: 'post',
          handler(error?: Error): void {
            if (error) {
              return;
            }
            const distDir = path.resolve(__dirname, 'dist');
            if (!fs.existsSync(distDir)) {
              return;
            }

            // Safety net in case app.html remained
            const distAppHtml = path.join(distDir, 'app.html');
            const distIndexHtml = path.join(distDir, 'index.html');
            if (fs.existsSync(distAppHtml) && !fs.existsSync(distIndexHtml)) {
              fs.renameSync(distAppHtml, distIndexHtml);
            }

            // Safety net: ensure sw.js references index.html (not app.html)
            const distSw = path.join(distDir, 'sw.js');
            if (fs.existsSync(distSw)) {
              const swContent = fs.readFileSync(distSw, 'utf-8');
              if (swContent.includes('app.html')) {
                fs.writeFileSync(distSw, swContent.replaceAll('app.html', 'index.html'));
              }
            }

            // 1. Mirror complete bundle into docs/ (for main -> /docs)
            const docsDir = path.resolve(__dirname, 'docs');
            fs.rmSync(docsDir, { recursive: true, force: true });
            fs.cpSync(distDir, docsDir, { recursive: true, force: true });

            // 2. Mirror standalone compiled files to repo root (for main -> / (root))
            const rootDir = __dirname;
            const rootAssets = path.join(rootDir, 'assets');
            const distAssets = path.join(distDir, 'assets');
            fs.rmSync(rootAssets, { recursive: true, force: true });
            if (fs.existsSync(distAssets)) {
              fs.cpSync(distAssets, rootAssets, { recursive: true, force: true });
            }

            // Remove stale root workbox-*.js before copying fresh one
            for (const entry of fs.readdirSync(rootDir)) {
              if (/^workbox-[a-zA-Z0-9_-]+\.js$/.test(entry)) {
                fs.rmSync(path.join(rootDir, entry), { force: true });
              }
            }

            const rootFiles = [
              'index.html',
              'manifest.webmanifest',
              'sw.js',
              '.nojekyll',
              'icon.svg',
              'apple-touch-icon.png',
              'pwa-192x192.png',
              'pwa-512x512.png',
              'pwa-maskable-512x512.png',
            ];
            for (const entry of fs.readdirSync(distDir)) {
              if (/^workbox-[a-zA-Z0-9_-]+\.js$/.test(entry)) {
                rootFiles.push(entry);
              }
            }
            for (const name of rootFiles) {
              const srcPath = path.join(distDir, name);
              if (fs.existsSync(srcPath)) {
                fs.copyFileSync(srcPath, path.join(rootDir, name));
              }
            }
          },
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'jszip'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
