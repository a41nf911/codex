import { defineConfig, devices } from '@playwright/test';
const gl = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const launchOptions = { args: gl, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) };
const { defaultBrowserType: _d, ...phone } = devices['iPhone 14 landscape'];
/** Chromium with a software GPU. These runs check behaviour, not real-device speed. */
export default defineConfig({
  testDir: 'tests/e2e', timeout: 90_000, expect: { timeout: 20_000 }, workers: 2, fullyParallel: true, retries: process.env.CI ? 1 : 0, reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4173', launchOptions, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /touch/, use: { viewport: { width: 960, height: 540 } } },
    { name: 'phone', testMatch: /touch/, use: { ...phone, deviceScaleFactor: 1 } },
  ],
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
