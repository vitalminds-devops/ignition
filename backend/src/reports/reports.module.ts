import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [AuditModule, PrismaModule, VehiclesModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
