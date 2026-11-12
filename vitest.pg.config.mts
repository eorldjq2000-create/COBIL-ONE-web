import { defineConfig } from 'vitest/config';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));
const objectStoreDir = join(tmpdir(), 'cobil-pgtest-objects');
mkdirSync(objectStoreDir, { recursive: true });

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      OBJECT_STORE: 'local',
      OBJECT_STORE_DIR: objectStoreDir,
      COBIL_TEST_GRANT_ALL_MODULES: '1',
    },
    include: ['tests/pg/**/*.test.ts'],
    exclude: ['apps/**', 'node_modules/**', '.next/**', 'src/**'],
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': resolve(rootDir, './src'),
    },
  },
});
