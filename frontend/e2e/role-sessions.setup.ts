import { expect, test as setup } from '@playwright/test';
import {
  ADMIN_SESSION,
  API,
  FLEET_SESSION,
  MAINTENANCE_SESSION,
  apiContext,
} from './driver-fixtures';

// The workflow seeds the role accounts, and users.admin.test, with admin.test's password; J1 changes only admin.test's.
const password = process.env.SEED_ADMIN_PASSWORD ?? '';
const sessions = [
  [process.env.SEED_USERS_ADMIN_USERNAME ?? 'users.admin.test', ADMIN_SESSION],
  [process.env.SEED_FLEET_USERNAME ?? 'fleet.test', FLEET_SESSION],
  ['maintenance.test', MAINTENANCE_SESSION],
] as const;

// One sign-in per role for the whole run keeps the suite under the API's sign-in limits (AC-01.5).
for (const [username, path] of sessions) {
  setup(
    `sign ${username} in for the seeded-role specs`,
    async ({ baseURL }) => {
      const api = await apiContext(baseURL);
      const login = await api.post(API + '/auth/login', {
        data: { username, password },
      });
      expect(login.status(), `${username} signs in`).toBe(200);
      await api.storageState({ path });
      await api.dispose();
    },
  );
}
