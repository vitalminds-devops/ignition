import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { LookupsModule } from '#src/lookups/lookups.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehicleActivityRegistry } from './vehicle-activity.registry.js';
import { VehicleComplianceRegistry } from './vehicle-compliance.registry.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

@Module({
  imports: [PrismaModule, AuditModule, LookupsModule],
  controllers: [VehiclesController],
  providers: [
    VehiclesService,
    VehicleActivityRegistry,
    VehicleComplianceRegistry,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [
    VehiclesService,
    VehicleActivityRegistry,
    VehicleComplianceRegistry,
  ],
})
export class VehiclesModule {}
