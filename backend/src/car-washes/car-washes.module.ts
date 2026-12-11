import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesModule } from '#src/files/files.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { carWashPhotoResolver } from './car-wash-photo.resolver.js';
import { CarWashesController } from './car-washes.controller.js';
import { CarWashesService } from './car-washes.service.js';

@Module({
  imports: [PrismaModule, AuditModule, FilesModule, VehiclesModule],
  controllers: [CarWashesController],
  providers: [CarWashesService, { provide: CLOCK, useValue: () => new Date() }],
})
export class CarWashesModule implements OnModuleInit {
  constructor(private readonly files: FileOwnerRegistry) {}

  onModuleInit(): void {
    this.files.register('CAR_WASH_PHOTO', carWashPhotoResolver);
  }
}
