import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base keeps assets behind the Worker static router working on deep links.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
});