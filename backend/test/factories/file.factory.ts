import { randomUUID } from 'node:crypto';
import type {
  File,
  Prisma,
  PrismaClient,
} from '#src/generated/prisma/client.js';

export function createFile(
  prisma: PrismaClient,
  uploadedById: string,
  overrides: Partial<Prisma.FileUncheckedCreateInput> = {},
): Promise<File> {
  return prisma.file.create({
    data: {
      category: 'LICENSE_IMAGE',
      storageKey: randomUUID(),
      originalName: 'sample.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      uploadedById,
      ...overrides,
    },
  });
}
