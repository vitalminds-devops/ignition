import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesModule } from '#src/files/files.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SettingsModule } from '#src/settings/settings.module.js';
import { VehicleComplianceRegistry } from '#src/vehicles/vehicle-compliance.registry.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';
import { complianceDocumentResolver } from './compliance-document.resolver.js';
import { ComplianceController } from './compliance.controller.js';
import { ComplianceService } from './compliance.service.js';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    FilesModule,
    SettingsModule,
    VehiclesModule,
  ],
  controllers: [ComplianceController],
  providers: [
    ComplianceService,
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [ComplianceService],
})
export class ComplianceModule implements OnModuleInit {
  constructor(
    private readonly files: FileOwnerRegistry,
    private readonly vehicleCompliance: VehicleComplianceRegistry,
    private readonly compliance: ComplianceService,
  ) {}

  onModuleInit(): void {
    this.files.register('COMPLIANCE_DOCUMENT', complianceDocumentResolver);
    this.vehicleCompliance.register(this.compliance);
  }
}
