import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { LookupsModule } from '#src/lookups/lookups.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehicleActivityRegistry } from './vehicle-activity.registry.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

@Module({
  imports: [PrismaModule, AuditModule, LookupsModule],
  controllers: [VehiclesController],
  providers: [VehiclesService, VehicleActivityRegistry],
  exports: [VehiclesService, VehicleActivityRegistry],
})
export class VehiclesModule {}
