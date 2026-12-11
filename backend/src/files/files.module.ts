import { Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '#src/config/app-config.js';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { FileOwnerRegistry } from './file-owner.registry.js';
import { FILE_STORAGE, FilesystemStorage } from './file-storage.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { OrphanUploadCleanupJob } from './orphan-upload-cleanup.job.js';
import { createS3Storage } from './s3-storage.js';

@Module({
  imports: [PrismaModule, JobsModule],
  controllers: [FilesController],
  providers: [
    FileOwnerRegistry,
    FilesService,
    OrphanUploadCleanupJob,
    {
      provide: FILE_STORAGE,
      inject: [appConfig.KEY],
      useFactory: (config: ConfigType<typeof appConfig>) =>
        config.storageDriver === 's3'
          ? createS3Storage(config.s3)
          : new FilesystemStorage(config.uploadsDir),
    },
  ],
  exports: [FILE_STORAGE, FileOwnerRegistry, FilesService],
})
export class FilesModule {}
