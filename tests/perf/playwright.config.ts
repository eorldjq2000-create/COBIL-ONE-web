import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 30000,
  use: {
    ...devices['Desktop Chrome'],
    screenshot: 'off',
  },
});
