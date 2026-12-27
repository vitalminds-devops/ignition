import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesModule } from '#src/files/files.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehicleActivityRegistry } from '#src/vehicles/vehicle-activity.registry.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { ChecklistsController } from './checklists.controller.js';
import { ChecklistsService } from './checklists.service.js';
import { odometerPhotoResolver } from './odometer-photo.resolver.js';

@Module({
  imports: [PrismaModule, AuditModule, FilesModule, VehiclesModule],
  controllers: [ChecklistsController],
  providers: [
    ChecklistsService,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [ChecklistsService],
})
export class ChecklistsModule implements OnModuleInit {
  constructor(
    private readonly files: FileOwnerRegistry,
    private readonly activity: VehicleActivityRegistry,
  ) {}

  onModuleInit(): void {
    this.files.register('ODOMETER_PHOTO', odometerPhotoResolver);
    this.activity.register({
      getActivity: async (vehicleId, tx) => ({
        hasOpenTrip:
          (await tx.checklist.count({ where: { vehicleId, status: 'OPEN' } })) >
          0,
      }),
    });
  }
}
