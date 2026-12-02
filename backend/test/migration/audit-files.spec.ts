import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  auditFiles,
  isSafeLegacyFilename,
} from '../../scripts/migration/audit-files.js';

describe('legacy attachments', () => {
  let workspace: string;
  const sample = '%PDF-1.4\n%%EOF\n';
  const receipt = {
    table: 'jo_receipt',
    id: '1',
    kind: 'receipt',
    filename: 'one.pdf',
  } as const;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'vms-attachment-test-'));
    await mkdir(join(workspace, 'uploads'));
  });
  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it.each([
    '../receipt.pdf',
    'C:\\file.pdf',
    'first.pdf:stream',
    'NUL.pdf',
    '..',
    'name.pdf ',
  ])('rejects unsafe basename %s', (name) => {
    expect(isSafeLegacyFilename(name)).toBe(false);
  });

  it('hashes exact matches and reports missing and incorrect receipt sizes', async () => {
    await writeFile(join(workspace, 'uploads', 'one.pdf'), sample);
    const result = await auditFiles(workspace, 'uploads', [
      receipt,
      { ...receipt, id: '2', expectedSize: 1 },
      { ...receipt, id: '3', filename: 'missing.pdf' },
    ]);
    expect(result).toMatchObject({
      references: 3,
      matchedPhysicalFiles: 1,
      distinctVerifiedChecksums: 1,
    });
    expect(result.entries[0]?.status).toBe('VERIFIED');
    expect(result.entries[0]?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.anomalies.map(({ code }) => code)).toEqual([
      'FILE_SIZE_MISMATCH',
      'FILE_MISSING',
    ]);
    expect(JSON.stringify(result)).not.toContain('one.pdf');
  });

  it('accounts for ambiguous basenames without choosing a file', async () => {
    await mkdir(join(workspace, 'uploads', 'nested'));
    await writeFile(join(workspace, 'uploads', 'one.pdf'), sample);
    await writeFile(join(workspace, 'uploads', 'nested', 'one.pdf'), sample);
    const result = await auditFiles(workspace, 'uploads', [receipt]);
    expect(result).toMatchObject({
      references: 1,
      physicalFiles: 2,
      matchedPhysicalFiles: 0,
    });
    expect(result.anomalies[0]?.code).toBe('FILE_AMBIGUOUS');
  });
});
