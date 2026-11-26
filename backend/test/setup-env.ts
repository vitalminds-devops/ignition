import { tmpdir } from 'node:os';
import { inject } from 'vitest';

process.env.DATABASE_URL = inject('databaseUrl');
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.UPLOADS_DIR = tmpdir();
process.env.LOG_LEVEL = 'silent';
