import { createRequire } from 'node:module';

/** Use the API's dedicated loopback database only for fixtures the API cannot create. */
export async function writeFixture(
  sql: string,
  values: string[],
): Promise<number> {
  const url = URL.parse(process.env.DATABASE_URL ?? '');
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !['/ignition_test', '/ignition_browser_closure'].includes(url.pathname)
  ) {
    throw new Error(
      'Browser fixtures require the isolated loopback Playwright database.',
    );
  }
  const require = createRequire(
    new URL('../../backend/package.json', import.meta.url),
  );
  const { Client } = require('pg') as {
    Client: new (options: { connectionString: string }) => {
      connect(): Promise<void>;
      query(sql: string, values: string[]): Promise<{ rowCount: number }>;
      end(): Promise<void>;
    };
  };
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    return (await client.query(sql, values)).rowCount;
  } finally {
    await client.end();
  }
}
