import { expect, test as setup } from '@playwright/test';
import { ADMIN_SESSION, API, apiContext } from './driver-fixtures';

// The workflow seeds users.admin.test with admin.test's password; J1 changes only admin.test's.
const admin = process.env.SEED_USERS_ADMIN_USERNAME ?? 'users.admin.test';

// One Admin sign-in for every phone journey's setup keeps the suite under the API's sign-in limits.
setup('sign the Admin in for driver fixtures', async ({ baseURL }) => {
  const api = await apiContext(baseURL);
  const login = await api.post(API + '/auth/login', {
    data: { username: admin, password: process.env.SEED_ADMIN_PASSWORD ?? '' },
  });
  expect(login.status(), 'the seeded Admin signs in').toBe(200);
  await api.storageState({ path: ADMIN_SESSION });
  await api.dispose();
});
