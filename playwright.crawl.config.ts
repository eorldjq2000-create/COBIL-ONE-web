import { defineConfig, devices } from '@playwright/test';

// 로컬판 전 화면 크롤 전용 — tests/e2e/crawl/run-crawl.mjs 가 서버를 띄운 뒤 부른다.
export default defineConfig({
  testDir: './tests/e2e/crawl',
  testMatch: 'crawl.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 3 * 60 * 60 * 1000,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3210',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
