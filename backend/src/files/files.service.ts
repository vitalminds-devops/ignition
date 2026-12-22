import { subject } from '@casl/ability';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { ApiException } from '#src/common/api-error.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { FileCategory, Prisma } from '#src/generated/prisma/client.js';
import type { ComplianceType } from '#src/generated/prisma/enums.js';
import { inspectUpload } from './file-content.js';
import { FileOwnerRegistry } from './file-owner.registry.js';
import { FILE_STORAGE } from './file-storage.js';
import type { FileStorage } from './file-storage.js';
import type { UploadInput } from './files.schemas.js';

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
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly owners: FileOwnerRegistry,
  ) {}

  async upload(
    input: UploadInput,
    file: Express.Multer.File,
    { userId, ability }: { userId: string; ability: AppAbility },
  ) {
    const { category } = input;
    if (!ability.can('create', subject('File', { category })))
      throw new ForbiddenException();
    const safeName = basename(file.originalname.replaceAll('\\', '/')).replace(
      /\p{Cc}/gu,
      '_',
    );
    const { mimeType, thumbnail } = await inspectUpload(
      category,
      safeName,
      file.buffer,
    );
    const extension = extname(safeName);
    const stem = safeName.slice(0, safeName.length - extension.length);
    const originalName =
      Array.from(stem)
        .slice(0, 255 - extension.length)
        .join('') + extension;
    const directory =
      input.category === 'COMPLIANCE_DOCUMENT'
        ? `${category}/${input.complianceType}`
        : category;
    const storageKey = `${directory}/${randomUUID()}`;
    const thumbnailKey = thumbnail ? `${storageKey}.jpg` : null;
    const stored: string[] = [];

    try {
      await this.storage.write(storageKey, file.buffer, mimeType);
      stored.push(storageKey);
      if (thumbnailKey && thumbnail) {
        await this.storage.write(thumbnailKey, thumbnail, 'image/jpeg');
        stored.push(thumbnailKey);
      }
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
      await Promise.allSettled(stored.map((key) => this.storage.remove(key)));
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
    const stream = await this.storage.open(key);
    if (!stream) throw new NotFoundException();
    return new StreamableFile(stream, {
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
    complianceType?: ComplianceType,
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
    if (
      complianceType &&
      !file.storageKey.startsWith(`COMPLIANCE_DOCUMENT/${complianceType}/`)
    )
      throw new ApiException(422, 'FILE_CATEGORY_MISMATCH', {
        message: 'Upload a document for this compliance type.',
      });
  }

  /** Deletes a file its owner just released, in the owner's transaction (NFR-08). */
  async delete(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const file = await this.lockFile(tx, id);
    if (!file) return;
    await tx.file.delete({ where: { id }, select: { id: true } });
    if (file.thumbnailKey) await this.storage.remove(file.thumbnailKey);
    await this.storage.remove(file.storageKey);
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
          if (file.thumbnailKey) await this.storage.remove(file.thumbnailKey);
          await this.storage.remove(file.storageKey);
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
}

function disposition(name: string): string {
  const ascii = name.replace(/[^A-Za-z0-9._ -]/g, '_') || 'download';
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16),
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
