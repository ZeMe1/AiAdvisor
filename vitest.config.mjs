import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.mjs'],
    setupFiles: ['./test/setup.mjs'],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
