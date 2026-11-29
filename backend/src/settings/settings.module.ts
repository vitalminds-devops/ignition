import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';

@Module({
  imports: [PrismaModule, AuditModule, JobsModule],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
