import { S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { S3Storage } from './s3-storage.js';

describe('MinIO file storage', () => {
  const bucket = 'vms-test-uploads';
  const key = 'LICENSE_IMAGE/3fbd97cc-1281-4422-a325-e4f78465284a';
  const bucketPath = '/' + bucket + '/';
  const objectPath = bucketPath + key;
  const bytes = Buffer.from('attachment content');
  const handle = vi.fn<
    (
      request: unknown,
      options?: unknown,
    ) => Promise<{
      response: {
        statusCode: number;
        headers: Record<string, string>;
        body?: Readable;
      };
    }>
  >();
  let storage: S3Storage;
  let client: S3Client;

  beforeEach(() => {
    handle.mockReset();
    handle.mockResolvedValue({ response: { statusCode: 200, headers: {} } });
    client = new S3Client({
      endpoint: 'http://localhost:9000',
      forcePathStyle: true,
      region: 'us-east-1',
      credentials: {
        accessKeyId: 'test-access',
        secretAccessKey: 'test-secret',
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      requestHandler: { handle, destroy: vi.fn() },
    });
    storage = new S3Storage(client, bucket);
  });

  afterEach(() => {
    storage.close();
  });

  it('writes the file under the existing key with no overwrite', async () => {
    await storage.write(key, bytes, 'image/jpeg');
    expect(handle.mock.calls[0][0]).toMatchObject({
      method: 'PUT',
      path: objectPath,
      body: bytes,
      headers: { 'content-type': 'image/jpeg', 'if-none-match': '*' },
    });
    expect(handle.mock.calls[0][1]).toHaveProperty('abortSignal');
  });

  it('streams the bytes stored under the key', async () => {
    const body = Readable.from([bytes]);
    handle.mockResolvedValue({
      response: { statusCode: 200, headers: {}, body },
    });
    await expect(storage.open(key)).resolves.toBe(body);
    expect(handle.mock.calls[0][0]).toMatchObject({
      method: 'GET',
      path: objectPath,
    });
  });

  it('treats a missing key as an absent file', async () => {
    handle.mockResolvedValue({
      response: {
        statusCode: 404,
        headers: { 'content-type': 'application/xml' },
        body: Readable.from([
          Buffer.from('<Error><Code>NoSuchKey</Code></Error>'),
        ]),
      },
    });
    await expect(storage.open(key)).resolves.toBeUndefined();
  });

  it('propagates a failed bucket health check', async () => {
    handle.mockResolvedValue({ response: { statusCode: 403, headers: {} } });
    await expect(storage.check()).rejects.toMatchObject({
      $metadata: { httpStatusCode: 403 },
    });
    expect(handle.mock.calls[0][0]).toMatchObject({
      method: 'HEAD',
      path: bucketPath,
    });
  });

  it('deletes the object under the existing key', async () => {
    handle.mockResolvedValue({ response: { statusCode: 204, headers: {} } });
    await storage.remove(key);
    expect(handle.mock.calls[0][0]).toMatchObject({
      method: 'DELETE',
      path: objectPath,
    });
  });

  it('keeps reads, writes, and deletes inside the environment prefix', async () => {
    const scoped = new S3Storage(client, bucket, 'uploads-staging');
    const complianceKey =
      'COMPLIANCE_DOCUMENT/REGISTRATION/3fbd97cc-1281-4422-a325-e4f78465284a';
    const path = bucketPath + 'uploads-staging/' + complianceKey;
    handle.mockResolvedValueOnce({
      response: { statusCode: 200, headers: {}, body: Readable.from([bytes]) },
    });

    await scoped.open(complianceKey);
    await scoped.write(complianceKey, bytes, 'image/jpeg');
    await scoped.remove(complianceKey);

    expect(handle.mock.calls.map(([request]) => request)).toMatchObject([
      { method: 'GET', path },
      { method: 'PUT', path },
      { method: 'DELETE', path },
    ]);
  });

  it('checks readiness with a list request scoped to the prefix', async () => {
    const scoped = new S3Storage(client, bucket, 'uploads-staging');
    handle.mockResolvedValue({
      response: {
        statusCode: 200,
        headers: { 'content-type': 'application/xml' },
        body: Readable.from([
          Buffer.from(
            '<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>',
          ),
        ]),
      },
    });

    await scoped.check();
    expect(handle.mock.calls[0][0]).toMatchObject({
      method: 'GET',
      path: bucketPath,
      query: { 'list-type': '2', 'max-keys': '1', prefix: 'uploads-staging/' },
    });
  });
});
