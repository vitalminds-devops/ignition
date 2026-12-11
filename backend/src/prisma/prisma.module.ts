import { Inject, Injectable, Module } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '#src/config/app-config.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { createPrismaClient } from './prisma-client.js';

const prismaProvider = {
  provide: PrismaClient,
  inject: [appConfig.KEY],
  useFactory: (config: ConfigType<typeof appConfig>): PrismaClient =>
    createPrismaClient(config.databaseUrl),
};

@Injectable()
class PrismaShutdown implements OnModuleDestroy {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async onModuleDestroy(): Promise<void> {
    await this.prisma.$disconnect();
  }
}

@Module({
  providers: [prismaProvider, PrismaShutdown],
  exports: [PrismaClient],
})
export class PrismaModule {}
