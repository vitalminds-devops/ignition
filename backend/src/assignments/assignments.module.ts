import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { DriverDeactivationRegistry } from '#src/drivers/driver-deactivation.registry.js';
import { DriversModule } from '#src/drivers/drivers.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehicleActivityRegistry } from '#src/vehicles/vehicle-activity.registry.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { AssignmentsController } from './assignments.controller.js';
import { AssignmentsService } from './assignments.service.js';

@Module({
  imports: [PrismaModule, AuditModule, DriversModule, VehiclesModule],
  controllers: [AssignmentsController],
  providers: [
    AssignmentsService,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [AssignmentsService],
})
export class AssignmentsModule implements OnModuleInit {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly activity: VehicleActivityRegistry,
    private readonly deactivation: DriverDeactivationRegistry,
  ) {}

  onModuleInit(): void {
    this.activity.register({
      getActivity: async (vehicleId, tx) => ({
        hasCurrentDriver: await this.assignments.hasCurrentDriver(
          vehicleId,
          tx,
        ),
      }),
    });
    this.deactivation.register({
      onDeactivate: (driverId, actorId, tx) =>
        this.assignments.endForDriver(driverId, actorId, tx),
    });
  }
}
