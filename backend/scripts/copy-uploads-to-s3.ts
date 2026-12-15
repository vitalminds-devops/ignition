import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { z } from 'zod';
import { s3Config, s3EnvSchema } from '#src/config/s3-config.js';
import type { FileStorage } from '#src/files/file-storage.js';
import { createS3Storage } from '#src/files/s3-storage.js';

const manifestSchema = z.object({
  files: z
    .array(
      z.object({
        key: z
          .string()
          .regex(
            /^(?:[A-Z_]+|COMPLIANCE_DOCUMENT\/(?:INSURANCE|REGISTRATION))\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}(?:\.jpg)?$/,
          ),
        checksum: z
          .string()
          .regex(/^[a-f\d]{64}$/i)
          .transform((value) => value.toLowerCase()),
      }),
    )
    .min(1),
});

async function objectDigest(
  storage: FileStorage,
  key: string,
): Promise<string | undefined> {
  const stream = await storage.open(key);
  if (!stream) return;
  const hash = createHash('sha256');
  for await (const chunk of stream as AsyncIterable<Buffer>) hash.update(chunk);
  return hash.digest('hex');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === '--') args.shift();
  const [directory, manifestFile] = args;
  if (args.length !== 2 || !directory || !manifestFile)
    throw new Error(
      'Usage: pnpm run uploads:copy-to-s3 <source-directory> <file-manifest.json>',
    );

  const env = s3EnvSchema.safeParse(process.env);
  if (!env.success)
    throw new Error(
      `Invalid environment settings: ${env.error.issues.map(({ path }) => path.join('.')).join(', ')}`,
    );
  const manifest = manifestSchema.safeParse(
    JSON.parse(await readFile(manifestFile, 'utf8')) as unknown,
  );
  if (!manifest.success) throw new Error('Invalid file manifest.');
  const { files } = manifest.data;
  if (new Set(files.map(({ key }) => key)).size !== files.length)
    throw new Error('Duplicate storage key in file manifest.');

  const root = await realpath(directory);
  const prefix = root.endsWith(sep) ? root : root + sep;
  const storage = createS3Storage(s3Config(env.data));
  let copied = 0;
  try {
    await storage.check();
    for (const { key, checksum } of files) {
      const path = await realpath(resolve(root, key));
      if (!path.startsWith(prefix))
        throw new Error(`Source is outside the upload directory: ${key}`);
      const data = await readFile(path);
      if (createHash('sha256').update(data).digest('hex') !== checksum)
        throw new Error(`Source checksum mismatch: ${key}`);

      const existing = await objectDigest(storage, key);
      if (existing === checksum) continue;
      if (existing !== undefined)
        throw new Error(`Bucket object checksum mismatch: ${key}`);
      await storage.write(key, data, 'application/octet-stream');
      if ((await objectDigest(storage, key)) !== checksum)
        throw new Error(`Copied object failed checksum verification: ${key}`);
      copied++;
    }
  } finally {
    storage.close();
  }
  console.log(
    'Verified %d objects (%d copied, %d already present).',
    files.length,
    copied,
    files.length - copied,
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Upload copy failed.');
  process.exitCode = 1;
}
