import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { inspectUpload } from '#src/files/file-content.js';
import type { FileCategory } from '#src/generated/prisma/client.js';
import { InspectionError } from './config.js';
import type { Anomaly, summarizeInventory } from './inventory.js';
import type { LegacyReader } from './legacy.js';

const MAX_BYTES = 5 * 1024 * 1024;
const KIND_TO_CATEGORY = {
  licenseFront: 'LICENSE_IMAGE',
  licenseBack: 'LICENSE_IMAGE',
  insurance: 'COMPLIANCE_DOCUMENT',
  registration: 'COMPLIANCE_DOCUMENT',
  receipt: 'JOB_ORDER_RECEIPT',
} as const satisfies Record<string, FileCategory>;

type Kind = keyof typeof KIND_TO_CATEGORY;
export interface Reference {
  table: 'drivers' | 'insurance' | 'registration' | 'jo_receipt';
  id: string;
  kind: Kind;
  filename: string | null;
  expectedMime?: string;
  expectedSize?: number;
}

type Inventory = ReturnType<typeof summarizeInventory>['inventory'];

export function isSafeLegacyFilename(name: string): boolean {
  return (
    name !== '' &&
    name === name.trim() &&
    basename(name) === name &&
    !/[/:\\<>"|?*\p{Cc}]/u.test(name) &&
    !/[. ]$/.test(name) &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)
  );
}

export async function extractFileReferences(
  read: LegacyReader,
  inventory: Inventory,
): Promise<Reference[]> {
  function scoped<T>(sql: string, ids: string[]): Promise<T[]> {
    return ids.length ? read<T>(sql, [ids]) : Promise.resolve([]);
  }
  const licenses = await scoped<{
    id: string;
    front: string | null;
    back: string | null;
  }>(
    'SELECT CAST(id AS CHAR) AS id, license_image_front AS front, license_image_back AS back FROM drivers WHERE id IN (?) ORDER BY drivers.id',
    inventory.drivers.inScopeIds,
  );
  const insurance = await scoped<{ id: string; filename: string | null }>(
    'SELECT CAST(id AS CHAR) AS id, insurance_image AS filename FROM insurance WHERE id IN (?) ORDER BY insurance.id',
    inventory.insurance.inScopeIds,
  );
  const registration = await scoped<{ id: string; filename: string | null }>(
    'SELECT CAST(id AS CHAR) AS id, registration_image AS filename FROM registration WHERE id IN (?) ORDER BY registration.id',
    inventory.registration.inScopeIds,
  );
  const receipts = await scoped<{
    id: string;
    filename: string | null;
    expectedMime: string;
    expectedSize: number;
  }>(
    'SELECT CAST(id AS CHAR) AS id, file_name AS filename, mime_type AS expectedMime, file_size AS expectedSize FROM jo_receipt WHERE id IN (?) ORDER BY jo_receipt.id',
    inventory.jo_receipt.inScopeIds,
  );
  return [
    ...licenses.flatMap(({ id, front, back }): Reference[] => [
      { table: 'drivers', kind: 'licenseFront', id, filename: front },
      { table: 'drivers', kind: 'licenseBack', id, filename: back },
    ]),
    ...insurance.map((row): Reference => ({
      ...row,
      table: 'insurance',
      kind: 'insurance',
    })),
    ...registration.map((row): Reference => ({
      ...row,
      table: 'registration',
      kind: 'registration',
    })),
    ...receipts.map((row): Reference => ({
      ...row,
      table: 'jo_receipt',
      kind: 'receipt',
    })),
  ];
}

function isInside(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return (
    path !== '' &&
    path !== '..' &&
    !path.startsWith(`..${sep}`) &&
    !isAbsolute(path)
  );
}

async function indexUploads(
  root: string,
): Promise<{ files: Map<string, string[]>; skipped: number }> {
  const files = new Map<string, string[]>();
  let skipped = 0;
  async function walk(directory: string): Promise<void> {
    const children = await readdir(directory, { withFileTypes: true });
    for (const item of children) {
      const path = join(directory, item.name);
      if (
        item.isSymbolicLink() ||
        relative(path, await realpath(path)) !== ''
      ) {
        skipped++;
        continue;
      }
      if (item.isDirectory()) await walk(path);
      else if (item.isFile()) {
        const matches = files.get(item.name) ?? [];
        matches.push(path);
        files.set(item.name, matches);
      } else skipped++;
    }
  }
  await walk(root);
  return { files, skipped };
}

function flag(reference: Reference, code: string, message: string): Anomaly {
  return {
    sourceTable: reference.table,
    legacyId: reference.id,
    field: reference.kind,
    code,
    message,
    severity: 'ERROR',
    blocking: true,
    resolutionRequired: true,
  };
}

async function verifyFile(
  reference: Reference,
  path: string,
  anomalies: Anomaly[],
) {
  const metadata = await lstat(path);
  if (!metadata.isFile() || relative(path, await realpath(path)) !== '') {
    anomalies.push(
      flag(
        reference,
        'FILE_PATH_INVALID',
        'The candidate file is no longer a safe regular file.',
      ),
    );
    return null;
  }
  if (!metadata.size || metadata.size > MAX_BYTES) {
    anomalies.push(
      flag(
        reference,
        metadata.size ? 'FILE_SIZE_MISMATCH' : 'FILE_EMPTY',
        'The file is empty or exceeds the 5 MiB category limit.',
      ),
    );
    return null;
  }
  const noFollow = process.platform === 'win32' ? 0 : constants.O_NOFOLLOW;
  const handle = await open(path, constants.O_RDONLY | noFollow);
  let bytes: Buffer;
  try {
    const opened = await handle.stat();
    if (
      !opened.isFile() ||
      opened.dev !== metadata.dev ||
      opened.ino !== metadata.ino
    ) {
      anomalies.push(
        flag(
          reference,
          'FILE_PATH_INVALID',
          'The file identity changed before reading.',
        ),
      );
      return null;
    }
    const buffer = Buffer.alloc(metadata.size + 1);
    const { bytesRead } = await handle.read(buffer);
    const after = await handle.stat();
    bytes = buffer.subarray(0, bytesRead);
    if (opened.mtimeMs !== after.mtimeMs || opened.size !== after.size) {
      anomalies.push(
        flag(
          reference,
          'FILE_SIZE_MISMATCH',
          'The source file changed while reading.',
        ),
      );
      return null;
    }
  } finally {
    await handle.close();
  }
  if (bytes.length !== metadata.size) {
    anomalies.push(
      flag(
        reference,
        'FILE_SIZE_MISMATCH',
        'The source file size changed while reading.',
      ),
    );
    return null;
  }
  const detected = await fileTypeFromBuffer(bytes).catch(() => undefined);
  if (
    !detected ||
    !['application/pdf', 'image/jpeg', 'image/png'].includes(detected.mime)
  ) {
    anomalies.push(
      flag(
        reference,
        'FILE_TYPE_MISMATCH',
        'The detected file type is unavailable or unsupported.',
      ),
    );
    return null;
  }
  if (
    detected.mime === 'application/pdf' &&
    !bytes.subarray(-4096).includes('%%EOF')
  ) {
    anomalies.push(
      flag(
        reference,
        'FILE_CORRUPTED',
        'The PDF is missing its end marker near the end of the file.',
      ),
    );
    return null;
  }
  if (
    reference.expectedMime !== undefined &&
    reference.expectedMime !== detected.mime
  ) {
    anomalies.push(
      flag(
        reference,
        'FILE_TYPE_MISMATCH',
        'Receipt MIME metadata differs from the detected file type.',
      ),
    );
  }
  if (
    reference.expectedSize !== undefined &&
    reference.expectedSize !== bytes.length
  ) {
    anomalies.push(
      flag(
        reference,
        'FILE_SIZE_MISMATCH',
        'Receipt size metadata differs from the observed file size.',
      ),
    );
  }
  try {
    await inspectUpload(
      KIND_TO_CATEGORY[reference.kind],
      basename(path),
      bytes,
    );
  } catch {
    anomalies.push(
      flag(
        reference,
        'FILE_CORRUPTED_OR_EXTENSION_MISMATCH',
        'The app rejected the file extension or image content.',
      ),
    );
    return null;
  }
  return {
    mimeType: detected.mime,
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export async function auditFiles(
  workspace: string,
  uploadPath: string,
  references: Reference[],
  includeSourcePaths = false,
) {
  const workspacePath = await realpath(workspace);
  const requested = resolve(workspacePath, uploadPath);
  const root = await realpath(requested);
  if (!isInside(workspacePath, root) || relative(requested, root) !== '') {
    throw new InspectionError(
      'Use a real upload directory inside the private migration workspace.',
      2,
    );
  }
  const { files, skipped } = await indexUploads(root);
  const matched = new Set<string>();
  const checksums = new Map<string, Set<string>>();
  const anomalies: Anomaly[] = [];
  const entries: {
    sourceTable: Reference['table'];
    legacyId: string;
    field: Reference['kind'];
    status: 'VERIFIED' | 'BLOCKED';
    sourcePath?: string;
    mimeType?: string;
    sizeBytes?: number;
    sha256?: string;
  }[] = [];
  for (const reference of references) {
    const identity = {
      sourceTable: reference.table,
      legacyId: reference.id,
      field: reference.kind,
    };
    if (!reference.filename || !isSafeLegacyFilename(reference.filename)) {
      anomalies.push(
        flag(
          reference,
          'FILE_PATH_INVALID',
          'The reference is absent or is not a safe basename.',
        ),
      );
      entries.push({ ...identity, status: 'BLOCKED' });
      continue;
    }
    const candidates = files.get(reference.filename) ?? [];
    if (candidates.length !== 1) {
      anomalies.push(
        flag(
          reference,
          candidates.length ? 'FILE_AMBIGUOUS' : 'FILE_MISSING',
          candidates.length
            ? 'Multiple physical files have the referenced basename.'
            : 'No exact basename match was found.',
        ),
      );
      entries.push({ ...identity, status: 'BLOCKED' });
      continue;
    }
    const path = candidates[0];
    matched.add(path);
    const before = anomalies.length;
    const verified = await verifyFile(reference, path, anomalies);
    if (verified && before === anomalies.length) {
      const sameContent = checksums.get(verified.sha256) ?? new Set<string>();
      sameContent.add(path);
      if (sameContent.size > 1) {
        anomalies.push({
          ...flag(
            reference,
            'FILE_DUPLICATE',
            'Distinct source file paths share the same checksum.',
          ),
          severity: 'WARNING',
          blocking: false,
          resolutionRequired: false,
        });
      }
      checksums.set(verified.sha256, sameContent);
      entries.push({
        ...identity,
        status: 'VERIFIED',
        ...verified,
        sourcePath: includeSourcePaths ? path : undefined,
      });
    } else entries.push({ ...identity, status: 'BLOCKED', ...verified });
  }
  const physicalFiles = [...files.values()].reduce(
    (sum, group) => sum + group.length,
    0,
  );
  return {
    references: references.length,
    physicalFiles,
    matchedPhysicalFiles: matched.size,
    unreferencedByScope: physicalFiles - matched.size,
    skippedUnsafeEntries: skipped,
    distinctVerifiedChecksums: checksums.size,
    duplicateContentSets: [...checksums.values()].filter(
      (paths) => paths.size > 1,
    ).length,
    entries,
    anomalies,
  };
}
