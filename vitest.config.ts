import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@/lib': path.resolve(rootDir, 'src/lib'),
      '@/components': path.resolve(rootDir, 'components'),
      '@': rootDir,
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/{unit,integration,usp,acceptance,support}/**/*.test.ts?(x)'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
});
