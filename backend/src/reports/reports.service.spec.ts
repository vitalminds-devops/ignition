import { Writable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { ReportsService } from './reports.service.js';

// A temp file whose discard fails, as when ExcelJS is still writing (#301).
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  createWriteStream: () =>
    new Writable({
      write: (_chunk, _encoding, callback) => {
        callback();
      },
      destroy: (_error, callback) => {
        callback(new Error('write after destroy'));
      },
    }),
}));

// One order fits; the material sheet's cap check then finds a row over the limit.
vi.mock('./report-sheets.js', () => ({
  reportSheets: () => [
    {
      name: 'Orders',
      headers: ['Job order'],
      load: (take: number, skip = 0) =>
        Promise.resolve(take === 1 || skip > 0 ? [] : [['JO-2026-0001']]),
    },
    {
      name: 'Materials',
      headers: ['Line'],
      load: () => Promise.resolve([[1]]),
    },
  ],
}));

function createService(): ReportsService {
  const prisma = { $transaction: (run: (tx: object) => unknown) => run({}) };
  const logger = { info: vi.fn(), warn: vi.fn() };
  return new ReportsService(
    prisma as never,
    {} as never,
    { record: vi.fn() } as never,
    logger as never,
  );
}

describe('ReportsService.download', () => {
  it('keeps REPORT_TOO_LARGE when discarding the temp file fails (#301)', async () => {
    await expect(
      createService().download(
        'job-orders-with-materials',
        {},
        'user-id',
        false,
      ),
    ).rejects.toMatchObject({ status: 422, code: 'REPORT_TOO_LARGE' });
  });
});
