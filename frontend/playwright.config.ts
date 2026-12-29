import { defineConfig, devices } from '@playwright/test';

const externalUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalUrl ?? 'http://localhost:3000';
const isLocalTestProxy = baseURL === 'https://127.0.0.1:3443';
const testAuth =
  process.env.SEED_ADMIN_USERNAME && process.env.SEED_ADMIN_PASSWORD;
const authTests = '**/auth.spec.ts';
const tutorialViewportTests = '**/tutorial-viewport.spec.ts';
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
  '**/legacy-validation.spec.ts',
  '**/admin-driver-login.spec.ts',
  '**/reports.spec.ts',
  '**/office-tutorials.spec.ts',
  '**/account-settings.spec.ts',
  '**/unsaved-changes.spec.ts',
];
// Driver journeys run on the phone profiles only, and also need the seed credentials.
const phoneJourneys = [
  '**/driver-trip.spec.ts',
  '**/driver-car-wash.spec.ts',
  '**/driver-install.spec.ts',
  '**/driver-settings.spec.ts',
  '**/driver-offline.spec.ts',
];
const phoneIgnore = testAuth
  ? seededTests
  : [...seededTests, ...phoneJourneys, tutorialViewportTests];
// Specs reuse the role sessions this setup project signs in once.
const sessionDependencies = testAuth ? ['role-sessions'] : [];
const desktopIgnore = testAuth
  ? phoneJourneys
  : [...seededTests, ...phoneJourneys, tutorialViewportTests];

const projectNames = {
  standard: ['desktop-chromium', 'pixel-7', 'iphone-14'],
  // CI runs each standard device in its own job.
  'desktop-chromium': ['desktop-chromium'],
  'pixel-7': ['pixel-7'],
  'iphone-14': ['iphone-14'],
  chromium: ['desktop-chromium', 'pixel-7'],
  firefox: ['desktop-firefox', 'phone-firefox'],
  webkit: ['desktop-webkit', 'iphone-14'],
  performance: ['pixel-7-performance'],
};
const suite = process.env.PLAYWRIGHT_SUITE ?? 'standard';
if (!Object.hasOwn(projectNames, suite)) {
  throw new Error(`Unknown Playwright suite: ${suite}`);
}
const selectedProjects = projectNames[suite as keyof typeof projectNames];

if (process.env.CI && (!externalUrl || !testAuth)) {
  throw new Error('CI requires the HTTPS base URL and J1 seed credentials.');
}
if (suite === 'performance' && (!externalUrl || !testAuth)) {
  throw new Error(
    'The performance suite requires a built app URL and seed credentials.',
  );
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: {
    baseURL,
    ignoreHTTPSErrors: isLocalTestProxy,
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
      testIgnore: desktopIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'pixel-7',
      use: {
        ...devices['Pixel 7'],
        // ignoreHTTPSErrors doesn't cover service worker scripts; J10 registers one over the self-signed proxy.
        launchOptions: isLocalTestProxy
          ? { args: ['--ignore-certificate-errors'] }
          : {},
      },
      testIgnore: phoneIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'iphone-14',
      use: { ...devices['iPhone 14'] },
      testIgnore: phoneIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'desktop-firefox',
      use: { ...devices['Desktop Firefox'] },
      // Long desktop journeys run multiple axe scans on CI. Keep the locator budgets.
      timeout: 60_000,
      testIgnore: desktopIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'phone-firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: devices['Pixel 7'].viewport,
      },
      testIgnore: phoneIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'desktop-webkit',
      use: { ...devices['Desktop Safari'] },
      timeout: 60_000,
      testIgnore: desktopIgnore,
      dependencies: sessionDependencies,
    },
    {
      name: 'pixel-7-performance',
      use: { ...devices['Pixel 7'] },
      testMatch: '**/driver-trip.spec.ts',
      dependencies: sessionDependencies,
    },
    { name: 'role-sessions', testMatch: /role-sessions\.setup\.ts/ },
  ].filter(
    ({ name }) =>
      selectedProjects.includes(name) || (testAuth && name === 'role-sessions'),
  ),
});
