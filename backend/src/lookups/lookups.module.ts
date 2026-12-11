import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { LookupsController } from './lookups.controller.js';
import { LookupsService } from './lookups.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [LookupsController],
  providers: [LookupsService],
  exports: [LookupsService],
})
export class LookupsModule {}
