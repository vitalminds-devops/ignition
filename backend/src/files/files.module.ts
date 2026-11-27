import { Module } from '@nestjs/common';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { FileOwnerRegistry } from './file-owner.registry.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { OrphanUploadCleanupJob } from './orphan-upload-cleanup.job.js';

@Module({
  imports: [PrismaModule, JobsModule],
  controllers: [FilesController],
  providers: [FileOwnerRegistry, FilesService, OrphanUploadCleanupJob],
  exports: [FileOwnerRegistry, FilesService],
})
export class FilesModule {}
