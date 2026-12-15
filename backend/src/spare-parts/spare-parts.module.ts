import { Module } from '@nestjs/common';
import { AuditModule } from '#src/audit/audit.module.js';
import { CLOCK } from '#src/common/clock.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { StockMovementsController } from '#src/stock-movements/stock-movements.controller.js';
import { StockMovementsService } from '#src/stock-movements/stock-movements.service.js';
import { SparePartsController } from './spare-parts.controller.js';
import { SparePartsService } from './spare-parts.service.js';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [SparePartsController, StockMovementsController],
  providers: [
    SparePartsService,
    StockMovementsService,
    // The idempotency interceptor reads the time from CLOCK.
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [SparePartsService],
})
export class SparePartsModule {}
