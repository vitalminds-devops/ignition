import { Injectable } from '@nestjs/common';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import type { FileCategory, Prisma } from '#src/generated/prisma/client.js';

export interface FileOwnerResolver {
  isReferenced(fileId: string, tx: Prisma.TransactionClient): Promise<boolean>;
  canRead(
    fileId: string,
    ability: AppAbility,
    tx: Prisma.TransactionClient,
  ): Promise<boolean>;
}

@Injectable()
export class FileOwnerRegistry {
  private readonly resolvers = new Map<FileCategory, FileOwnerResolver>();

  register(category: FileCategory, resolver: FileOwnerResolver): void {
    if (this.resolvers.has(category))
      throw new Error(`Duplicate file owner for ${category}`);
    this.resolvers.set(category, resolver);
  }

  get(category: FileCategory): FileOwnerResolver | undefined {
    return this.resolvers.get(category);
  }
}
