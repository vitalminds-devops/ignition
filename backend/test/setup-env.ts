import { tmpdir } from 'node:os';
import { afterAll } from 'vitest';
import { setupTestDatabase } from './setup-database.js';

const database = await setupTestDatabase();
process.env.DATABASE_URL = database.url;
afterAll(database.cleanup);
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.UPLOADS_DIR = tmpdir();
// Unhandled 500s log their stack frames, so a flaky failure in CI says where it threw (#301).
process.env.LOG_LEVEL = 'error';
