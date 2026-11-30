import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import { Can } from '#src/authz/policies.guard.js';
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import {
  movementCreateSchema,
  movementListSchema,
} from './stock-movements.schemas.js';
import type {
  MovementCreate,
  MovementList,
} from './stock-movements.schemas.js';
import { StockMovementsService } from './stock-movements.service.js';

@ApiTags('SpareParts')
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly movements: StockMovementsService) {}

  @Get()
  @Can('read', 'StockMovement')
  list(@Query({ schema: movementListSchema }) query: MovementList) {
    return this.movements.list(query);
  }

  @Post()
  @Can('create', 'StockMovement')
  @Audit('stock_movement.created')
  @Idempotent()
  create(@Body({ schema: movementCreateSchema }) input: MovementCreate) {
    return this.movements.create(input);
  }
}
