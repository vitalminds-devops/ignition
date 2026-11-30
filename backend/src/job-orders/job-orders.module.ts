import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';

@Module({
  imports: [PrismaModule, AuditModule, VehiclesModule],
  controllers: [JobOrdersController],
  providers: [JobOrdersService],
})
export class JobOrdersModule {}
