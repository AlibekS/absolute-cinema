import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

/**
 * Сборка ТВ-интерфейса (Samsung Tizen 5.5+ ≈ Chromium 69).
 *
 * Результат кладётся рядом с сайтом в `dist/tv/` и публикуется на GitHub Pages
 * вместе с ним (https://<user>.github.io/<repo>/tv/). Приложение-оболочка Tizen
 * из папки `tizen/` просто открывает эту страницу, поэтому обновления
 * интерфейса приезжают на телевизор без переустановки.
 *
 * - синтаксис понижается до Chromium 69 (optional chaining, ?? и т.д.);
 * - недостающие API (Object.fromEntries, String#replaceAll, globalThis…)
 *   добавляются полифилами core-js только там, где они реально используются.
 */
export default defineConfig({
  base: './',
  plugins: [
    react(),
    legacy({
      modernTargets: ['chrome >= 69'],
      modernPolyfills: true,
      renderLegacyChunks: false,
    }),
  ],
  build: {
    outDir: 'dist',
    // Основная сборка сайта уже лежит в dist — не стираем её.
    emptyOutDir: false,
    assetsDir: 'tv/assets',
    sourcemap: false,
    target: 'chrome69',
    cssTarget: 'chrome69',
    rollupOptions: {
      input: 'tv/index.html',
    },
  },
});
