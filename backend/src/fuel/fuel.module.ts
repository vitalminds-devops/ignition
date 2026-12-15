import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { FuelController } from './fuel.controller.js';
import { FuelService } from './fuel.service.js';

@Module({
  imports: [PrismaModule, AuditModule, VehiclesModule],
  controllers: [FuelController],
  providers: [FuelService, { provide: CLOCK, useValue: () => new Date() }],
  exports: [FuelService],
})
export class FuelModule {}
