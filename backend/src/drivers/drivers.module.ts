import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { AuthModule } from '#src/auth/auth.module.js';
import { CLOCK } from '#src/common/clock.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesModule } from '#src/files/files.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SettingsModule } from '#src/settings/settings.module.js';
import { DriversController } from './drivers.controller.js';
import { DriverDeactivationRegistry } from './driver-deactivation.registry.js';
import { DriversService } from './drivers.service.js';
import { DriverLicensesController } from './driver-licenses.controller.js';
import { DriverLicensesService } from './driver-licenses.service.js';
import { licenseImageResolver } from './license-image.resolver.js';

@Module({
  imports: [PrismaModule, AuditModule, AuthModule, FilesModule, SettingsModule],
  controllers: [DriversController, DriverLicensesController],
  providers: [
    DriversService,
    DriverLicensesService,
    DriverDeactivationRegistry,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [DriversService, DriverDeactivationRegistry],
})
export class DriversModule implements OnModuleInit {
  constructor(private readonly files: FileOwnerRegistry) {}

  onModuleInit(): void {
    this.files.register('LICENSE_IMAGE', licenseImageResolver);
  }
}
