import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  // Vite 8 transforms with Oxc, which honours tsconfig's "jsx: preserve" (set for Next);
  // tests that import .tsx modules need it compiled.
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: { '@': path.resolve(process.cwd(), 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      // Pure business-logic modules (the HTTP-adapter services in lib/services
      // are exercised by the backend integration checks, not unit-mocked here).
      include: [
        'src/data/courses.ts',
        'src/data/employees.ts',
        'src/data/analytics.ts',
        'src/data/notifications.ts',
        'src/lib/utils.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/test/**'],
    },
  },
});
