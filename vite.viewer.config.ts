import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  root: path.resolve(__dirname, 'viewer'),
  base: '/',
  build: {
    outDir: path.resolve(__dirname, 'dist/viewer'),
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@streaming': path.resolve(__dirname, 'streaming'),
    },
  },
});
