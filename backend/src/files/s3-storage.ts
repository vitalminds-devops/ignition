import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import type { s3Config } from '#src/config/s3-config.js';
import type { FileStorage } from './file-storage.js';

const REQUEST_TIMEOUT_MS = 15_000;
const HEALTH_TIMEOUT_MS = 2_000;

export function createS3Storage({
  bucket,
  prefix,
  ...options
}: ReturnType<typeof s3Config>): S3Storage {
  return new S3Storage(
    new S3Client({
      ...options,
      forcePathStyle: true,
      maxAttempts: 2,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
    bucket,
    prefix,
  );
}

export class S3Storage implements FileStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly prefix = '',
  ) {}

  async check(): Promise<void> {
    if (this.prefix) {
      await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: `${this.prefix}/`,
          MaxKeys: 1,
        }),
        { abortSignal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) },
      );
      return;
    }
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), {
      abortSignal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
  }

  async open(key: string): Promise<Readable | undefined> {
    try {
      const { Body } = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }),
        { abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      if (!(Body instanceof Readable))
        throw new Error('Invalid S3 response body.');
      return Body;
    } catch (error) {
      if (error instanceof NoSuchKey) return;
      throw error;
    }
  }

  async write(key: string, data: Buffer, mimeType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
        Body: data,
        ContentType: mimeType,
        IfNoneMatch: '*',
      }),
      { abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    );
  }

  async remove(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
      }),
      { abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    );
  }

  close(): void {
    this.client.destroy();
  }

  onModuleDestroy(): void {
    this.close();
  }

  private objectKey(key: string): string {
    return this.prefix ? `${this.prefix}/${key}` : key;
  }
}
