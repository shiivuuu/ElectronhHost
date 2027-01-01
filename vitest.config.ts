import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@streaming': path.resolve(__dirname, 'streaming'),
    },
  },
});
