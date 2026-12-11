import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inspectLegacy } from '../../scripts/migration/legacy.js';
import { inspectTarget } from '../../scripts/migration/target.js';

const { createConnection, createPrismaClient } = vi.hoisted(() => ({
  createConnection: vi.fn(),
  createPrismaClient: vi.fn(),
}));
vi.mock('mysql2/promise', () => ({ createConnection }));
vi.mock('#src/prisma/prisma-client.js', () => ({ createPrismaClient }));

beforeEach(() => vi.resetAllMocks());

describe('legacy snapshot connector', () => {
  const config = {
    host: '127.0.0.1',
    port: 3307,
    database: 'legacy_snapshot',
    user: 'reader',
    password: 'synthetic-password',
  } as const;

  it('enters a read-only consistent snapshot before reading the catalog', async () => {
    const grants = [
      { Grant: 'GRANT SELECT ON `legacy_snapshot`.* TO `reader`@`localhost`' },
    ];
    const query = vi
      .fn()
      .mockResolvedValueOnce([grants])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([
        [{ databaseName: 'different', version: '10.4.32-MariaDB' }],
      ]);
    const destroy = vi.fn();
    createConnection.mockResolvedValue({ query, destroy });

    await expect(inspectLegacy(config)).rejects.toThrow(
      'expected MariaDB snapshot',
    );

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        sql: 'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ',
      }),
    );
    expect(query).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        sql: 'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY',
      }),
    );
    expect(query).toHaveBeenCalledTimes(5);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('redacts connection errors', async () => {
    createConnection.mockRejectedValue(
      new Error('synthetic connection secret'),
    );
    await expect(inspectLegacy(config)).rejects.toThrow(
      /^Legacy inspection failed\./,
    );
  });
});

describe('PostgreSQL target connector', () => {
  const config = {
    url: 'postgresql://reader:synthetic-password@127.0.0.1/target_fixture',
    database: 'target_fixture',
    schema: 'public',
  };

  it('sets read-only before catalog access and stops on an unexpected database', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      $queryRaw: vi
        .fn()
        .mockResolvedValue([
          { databaseName: 'different', schemaName: 'public' },
        ]),
    };
    const transaction = vi.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    );
    const disconnect = vi.fn().mockResolvedValue(undefined);
    createPrismaClient.mockReturnValue({
      $transaction: transaction,
      $disconnect: disconnect,
    });

    await expect(inspectTarget(config)).rejects.toThrow(
      'configured database and schema',
    );

    expect(transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'RepeatableRead' }),
    );
    expect(tx.$executeRaw).toHaveBeenCalledExactlyOnceWith([
      'SET TRANSACTION READ ONLY',
    ]);
    expect(tx.$executeRaw).toHaveBeenCalledBefore(tx.$queryRaw);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
