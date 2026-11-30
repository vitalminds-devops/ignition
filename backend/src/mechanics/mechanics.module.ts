import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { MechanicsController } from './mechanics.controller.js';
import { MechanicsService } from './mechanics.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [MechanicsController],
  providers: [MechanicsService],
})
export class MechanicsModule {}
