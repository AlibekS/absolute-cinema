import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use relative base './' so the static bundle works on GitHub Pages
// under both https://<user>.github.io/<repo>/ and custom root domains.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query', 'zustand'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
