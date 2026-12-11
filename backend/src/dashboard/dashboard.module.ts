import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SettingsModule } from '#src/settings/settings.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [AuditModule, PrismaModule, SettingsModule, VehiclesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
