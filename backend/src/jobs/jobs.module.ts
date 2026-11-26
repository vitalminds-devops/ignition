import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from '#src/auth/auth.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { JobRunsService } from './job-runs.service.js';
import { SessionCleanupJob } from './session-cleanup.job.js';

@Module({
  imports: [ScheduleModule.forRoot(), PrismaModule, AuthModule],
  providers: [JobRunsService, SessionCleanupJob],
  exports: [JobRunsService, SessionCleanupJob],
})
export class JobsModule {}
