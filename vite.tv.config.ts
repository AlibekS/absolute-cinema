import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

/**
 * Сборка облегчённой ТВ-версии для браузеров LG (webOS) и Samsung (Tizen).
 *
 * - Современный бандл: Chromium >= 64 (LG webOS 5+ / Samsung Tizen 5.5+, 2020–2026)
 * - Legacy-фолбэк: Chromium >= 53 (популярные модели 2018–2019 на webOS 4 / Tizen 4–5)
 * - @supabase/supabase-js выделяется Rollup в ленивый async-чанк только при динамическом import()
 */
export default defineConfig({
  base: './',
  plugins: [
    react(),
    legacy({
      targets: ['chrome >= 53'],
      modernTargets: ['chrome >= 64'],
      modernPolyfills: true,
      renderLegacyChunks: true,
    }),
  ],
  build: {
    outDir: 'dist',
    // Основная сборка сайта уже лежит в dist — не стираем её.
    emptyOutDir: false,
    assetsDir: 'tv/assets',
    sourcemap: false,
    cssTarget: 'chrome61',
    rollupOptions: {
      input: 'tv/index.html',
    },
  },
});
