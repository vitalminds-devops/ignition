import { defineConfig, devices } from '@playwright/test';

const allBrowsers = process.env.PLAYWRIGHT_FULL === '1';
const externalUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalUrl ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: { baseURL, trace: 'retain-on-failure' },
  reporter: 'list',
  webServer: externalUrl
    ? undefined
    : {
        command: 'pnpm run dev --port 3000',
        url: `${baseURL}/healthz`,
        reuseExistingServer: !process.env.CI,
        env: {
          API_INTERNAL_URL:
            process.env.API_INTERNAL_URL ?? 'http://localhost:3001/api/v1',
          NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? '/api/v1',
        },
      },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'iphone-14', use: { ...devices['iPhone 14'] } },
    ...(allBrowsers
      ? [
          { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'desktop-webkit', use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
});
