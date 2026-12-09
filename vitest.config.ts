import { defineConfig } from 'vitest/config';

// The game logic is plain TypeScript with no DOM, so tests run in Node.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
