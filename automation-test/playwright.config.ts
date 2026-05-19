import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import { getRuntimeEnv } from './config/env';

dotenv.config();

const env = getRuntimeEnv();

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.ci,
  retries: env.ci ? 2 : 0,
  workers: env.workers ?? (env.ci ? 2 : undefined),
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['allure-playwright', { outputFolder: 'allure-results' }],
  ],
  outputDir: 'test-results',
  use: {
    baseURL: env.baseUrl,
    headless: !env.headed,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
  },
  globalSetup: './global-setup/index.ts',
  globalTeardown: './global-teardown/index.ts',
  projects: [
    {
      name: 'chromium-auth',
      // Login-only suite: clean browser (no storageState) so auth flows are real.
      testMatch: /\/login\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'chromium-no-auth',
      testIgnore: /\/login\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: './storage/admin.json',
      },
    },
    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },
    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 3000',
    cwd: '../frontend',
    url: env.baseUrl,
    reuseExistingServer: !env.ci,
    timeout: 120_000,
  },
});
