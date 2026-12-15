import { constants } from 'node:fs';
import { access, mkdir, open, rm, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';

export const FILE_STORAGE = Symbol('FILE_STORAGE');

export interface FileStorage {
  check(): Promise<void>;
  open(key: string): Promise<Readable | undefined>;
  write(key: string, data: Buffer, mimeType: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class FilesystemStorage implements FileStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  async check(): Promise<void> {
    if (!(await stat(this.root)).isDirectory())
      throw new Error('Invalid uploads directory.');
    await access(this.root, constants.W_OK);
  }

  async open(key: string): Promise<Readable | undefined> {
    try {
      const handle = await open(this.pathFor(key), 'r');
      return handle.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') return;
      throw error;
    }
  }

  async write(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const handle = await open(path, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(data);
      } finally {
        await handle.close();
      }
    } catch (error) {
      await Promise.allSettled([this.remove(key)]);
      throw error;
    }
  }

  remove(key: string): Promise<void> {
    return rm(this.pathFor(key), { force: true });
  }

  private pathFor(key: string): string {
    const path = resolve(this.root, key);
    if (
      !path.startsWith(this.root.endsWith(sep) ? this.root : this.root + sep) ||
      path === this.root
    ) {
      throw new Error('Invalid file storage key.');
    }
    return path;
  }
}
