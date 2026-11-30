import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SparePartsModule } from '#src/spare-parts/spare-parts.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';
import { JobOrderLifecycleService } from './job-order-lifecycle.service.js';
import { JobOrderVehicleActivity } from './job-order-vehicle-activity.js';

@Module({
  imports: [PrismaModule, AuditModule, VehiclesModule, SparePartsModule],
  controllers: [JobOrdersController],
  providers: [
    JobOrdersService,
    JobOrderLifecycleService,
    JobOrderVehicleActivity,
    { provide: CLOCK, useValue: () => new Date() },
  ],
})
export class JobOrdersModule {}
