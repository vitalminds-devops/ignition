import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from '#src/auth/auth.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { JobRunsService } from './job-runs.service.js';
import { SessionCleanupJob } from './session-cleanup.job.js';
import { VehicleStatusCheckJob } from './vehicle-status-check.job.js';

@Module({
  imports: [ScheduleModule.forRoot(), PrismaModule, AuthModule, VehiclesModule],
  providers: [JobRunsService, SessionCleanupJob, VehicleStatusCheckJob],
  exports: [JobRunsService, SessionCleanupJob],
})
export class JobsModule {}
