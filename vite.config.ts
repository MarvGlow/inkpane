import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  // Relative Pfade, damit die App auch unter einem Unterpfad (z. B. GitHub Pages) läuft
  base: './',
  // Versionsnummer aus package.json, sichtbar in der Kopfzeile
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2023',
    sourcemap: true,
    rolldownOptions: {
      // Zwei Seiten: Bedienansicht und Präsentationsfenster (eigenes, schlankes Bundle)
      input: {
        main: 'index.html',
        present: 'present.html',
      },
    },
  },
  plugins: [
    VitePWA({
      // Updates nicht automatisch einspielen: mitten im Unterricht soll nichts neu laden
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: './',
        name: 'Inkpane',
        short_name: 'Inkpane',
        description: 'PDFs zeigen, mit dem Stift darauf zeichnen und präsentieren – offline.',
        lang: 'de',
        start_url: './',
        scope: './',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        // „Öffnen mit → Inkpane“ im Explorer (File Handling API). Weitere Dateien landen als
        // Tabs im schon laufenden Fenster statt in einem neuen (launch_handler).
        file_handlers: [{ action: './', accept: { 'application/pdf': ['.pdf'] } }],
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
        background_color: '#1e293b',
        theme_color: '#1e293b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Die komplette App vorab cachen – inklusive PDF.js-Worker, CMaps, Schriften,
        // WASM-Decoder und Farbprofile (aus public/pdfjs/, siehe scripts/copy-pdfjs-assets.mjs)
        globPatterns: ['**/*.{html,js,mjs,css,png,svg,ico,woff2,ttf,pfb,bcmap,wasm,icc,json}'],
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Keine Laufzeit-Netzwerkzugriffe: es gibt bewusst kein runtimeCaching
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});
