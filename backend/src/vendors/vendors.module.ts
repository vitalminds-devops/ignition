import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { VendorsController } from './vendors.controller.js';
import { VendorsService } from './vendors.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [VendorsController],
  providers: [VendorsService],
})
export class VendorsModule {}
