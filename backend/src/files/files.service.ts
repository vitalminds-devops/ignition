import { subject } from '@casl/ability';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve, sep } from 'node:path';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { ApiException } from '#src/common/api-error.js';
import { appConfig } from '#src/config/app-config.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { FileCategory, Prisma } from '#src/generated/prisma/client.js';
import { inspectUpload } from './file-content.js';
import { FileOwnerRegistry } from './file-owner.registry.js';

const DAY_MS = 24 * 60 * 60 * 1_000;
const fileFields = {
  id: true,
  category: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  thumbnailKey: true,
} as const;

@Injectable()
export class FilesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    private readonly owners: FileOwnerRegistry,
  ) {}

  async upload(
    category: FileCategory,
    file: Express.Multer.File,
    userId: string,
    ability: AppAbility,
  ) {
    if (!ability.can('create', subject('File', { category })))
      throw new ForbiddenException();
    const safeName = basename(file.originalname.replaceAll('\\', '/')).replace(
      /\p{Cc}/gu,
      '_',
    );
    const originalName = Array.from(safeName).slice(0, 255).join('');
    const { mimeType, thumbnail } = await inspectUpload(
      category,
      originalName,
      file.buffer,
    );
    const storageKey = `${category}/${randomUUID()}`;
    const thumbnailKey = thumbnail ? `${storageKey}.jpg` : null;
    const stored: string[] = [];

    try {
      await mkdir(dirname(this.pathFor(storageKey)), {
        recursive: true,
        mode: 0o700,
      });
      await this.write(storageKey, file.buffer, stored);
      if (thumbnailKey && thumbnail)
        await this.write(thumbnailKey, thumbnail, stored);
      const row = await this.prisma.file.create({
        data: {
          category,
          storageKey,
          thumbnailKey,
          originalName,
          mimeType,
          sizeBytes: file.buffer.length,
          uploadedById: userId,
        },
        select: fileFields,
      });
      const { thumbnailKey: savedThumbnail, ...reference } = row;
      return { ...reference, hasThumbnail: savedThumbnail !== null };
    } catch (error) {
      await Promise.allSettled(stored.map((key) => this.remove(key)));
      throw error;
    }
  }

  async download(
    id: string,
    thumbnail: boolean,
    ability: AppAbility,
    inlineImage = false,
  ): Promise<StreamableFile> {
    const file = await this.prisma.file.findUnique({
      where: { id },
      select: { ...fileFields, storageKey: true },
    });
    if (
      !file ||
      !(await this.owners.get(file.category)?.canRead(id, ability, this.prisma))
    )
      throw new NotFoundException();
    if (
      inlineImage &&
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType)
    )
      throw new NotFoundException();
    const key = thumbnail ? file.thumbnailKey : file.storageKey;
    if (!key) throw new NotFoundException();
    const handle = await open(this.pathFor(key), 'r').catch(
      (error: unknown) => {
        if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT')
          throw new NotFoundException();
        throw error;
      },
    );
    return new StreamableFile(handle.createReadStream(), {
      type: thumbnail
        ? 'image/jpeg'
        : inlineImage
          ? file.mimeType
          : 'application/octet-stream',
      ...(inlineImage
        ? {}
        : {
            disposition: disposition(
              thumbnail ? 'thumbnail.jpg' : file.originalName,
            ),
          }),
      length: thumbnail ? undefined : file.sizeBytes,
    });
  }

  // Owning modules call this in the transaction that stores the file reference.
  async lockForAttachment(
    tx: Prisma.TransactionClient,
    id: string,
    category: FileCategory,
    uploaderId: string,
  ): Promise<void> {
    const file = await this.lockFile(tx, id);
    const owner = this.owners.get(category);
    if (
      !file ||
      file.category !== category ||
      file.uploadedById !== uploaderId ||
      !owner ||
      (await owner.isReferenced(id, tx))
    )
      throw new ApiException(422, 'FILE_CATEGORY_MISMATCH', {
        message: 'Choose an unused file of the required category.',
      });
  }

  /** Deletes a file its owner just released, in the owner's transaction (NFR-08). */
  async delete(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const file = await this.lockFile(tx, id);
    if (!file) return;
    await tx.file.delete({ where: { id }, select: { id: true } });
    if (file.thumbnailKey) await this.remove(file.thumbnailKey);
    await this.remove(file.storageKey);
  }

  async removeOrphans(now: Date): Promise<void> {
    const cutoff = new Date(now.getTime() - DAY_MS);
    let after: string | undefined;
    while (true) {
      const candidates = await this.prisma.file.findMany({
        where: { createdAt: { lt: cutoff }, id: { gt: after } },
        orderBy: { id: 'asc' },
        take: 100,
        select: { id: true },
      });
      for (const { id } of candidates) {
        await this.prisma.$transaction(async (tx) => {
          const file = await this.lockFile(tx, id);
          if (
            !file ||
            file.createdAt >= cutoff ||
            (await this.owners.get(file.category)?.isReferenced(id, tx))
          )
            return;
          if (file.thumbnailKey) await this.remove(file.thumbnailKey);
          await this.remove(file.storageKey);
          await tx.file.delete({ where: { id }, select: { id: true } });
        });
      }
      after = candidates.at(-1)?.id;
      if (candidates.length < 100) return;
    }
  }

  private async lockFile(tx: Prisma.TransactionClient, id: string) {
    // Prisma's query API does not expose row locks. Use the same lock for
    // attachment and deletion so neither can bypass the reference check.
    await tx.$queryRaw`SELECT id FROM files WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.file.findUnique({
      where: { id },
      select: {
        category: true,
        uploadedById: true,
        createdAt: true,
        storageKey: true,
        thumbnailKey: true,
      },
    });
  }

  private pathFor(key: string): string {
    const root = resolve(this.config.uploadsDir);
    const path = resolve(root, key);
    if (
      !path.startsWith(root.endsWith(sep) ? root : root + sep) ||
      path === root
    )
      throw new Error('Invalid file storage key.');
    return path;
  }

  private async write(key: string, data: Buffer, stored: string[]) {
    const handle = await open(this.pathFor(key), 'wx', 0o600);
    stored.push(key);
    try {
      await writeFile(handle, data);
    } finally {
      await handle.close();
    }
  }

  private remove(key: string) {
    return rm(this.pathFor(key), { force: true });
  }
}

function disposition(name: string): string {
  const ascii = name.replace(/[^A-Za-z0-9._ -]/g, '_') || 'download';
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16),
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
