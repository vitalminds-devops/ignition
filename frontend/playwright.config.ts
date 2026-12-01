import { defineConfig, devices } from '@playwright/test';

const allBrowsers = process.env.PLAYWRIGHT_FULL === '1';
const externalUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalUrl ?? 'http://localhost:3000';
const testAuth =
  process.env.SEED_ADMIN_USERNAME && process.env.SEED_ADMIN_PASSWORD;
const authTests = '**/auth.spec.ts';
// J3 to J9 sign in with seeded role accounts, so they need the seed credentials too.
const seededTests = [
  authTests,
  '**/compliance-renewal.spec.ts',
  '**/assignments.spec.ts',
  '**/fuel-entry.spec.ts',
  '**/maintenance-directory.spec.ts',
  '**/spare-parts.spec.ts',
  '**/job-orders.spec.ts',
  '**/job-order-lifecycle.spec.ts',
  '**/admin-driver-login.spec.ts',
];
// Driver journeys run on the phone profiles only, and also need the seed credentials.
const phoneJourneys = ['**/driver-trip.spec.ts', '**/driver-car-wash.spec.ts'];
const phoneIgnore = testAuth ? seededTests : [...seededTests, ...phoneJourneys];

if (process.env.CI && (!externalUrl || !testAuth)) {
  throw new Error('CI requires the HTTPS base URL and J1 seed credentials.');
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: {
    baseURL,
    ignoreHTTPSErrors: baseURL === 'https://127.0.0.1:3443',
    trace: 'retain-on-failure',
  },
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
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: testAuth ? phoneJourneys : [...seededTests, ...phoneJourneys],
    },
    {
      name: 'pixel-7',
      use: { ...devices['Pixel 7'] },
      testIgnore: phoneIgnore,
    },
    {
      name: 'iphone-14',
      use: { ...devices['iPhone 14'] },
      testIgnore: phoneIgnore,
    },
    ...(allBrowsers
      ? [
          {
            name: 'desktop-firefox',
            use: { ...devices['Desktop Firefox'] },
            testIgnore: [...seededTests, ...phoneJourneys],
          },
          {
            name: 'desktop-webkit',
            use: { ...devices['Desktop Safari'] },
            testIgnore: [...seededTests, ...phoneJourneys],
          },
        ]
      : []),
  ],
});
