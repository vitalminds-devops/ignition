import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import {
  orderCreateSchema,
  orderListSchema,
  orderUpdateSchema,
} from './job-orders.schemas.js';
import type {
  OrderCreate,
  OrderList,
  OrderUpdate,
} from './job-orders.schemas.js';
import { JobOrdersService } from './job-orders.service.js';

const id = ['jobOrderId', { schema: idSchema }] as const;

@ApiTags('JobOrders')
@Controller('job-orders')
export class JobOrdersController {
  constructor(private readonly orders: JobOrdersService) {}

  @Get()
  @Can('read', 'JobOrder')
  list(@Query({ schema: orderListSchema }) query: OrderList) {
    return this.orders.list(query);
  }

  @Post()
  @Can('create', 'JobOrder')
  @Audit('job_order.created')
  create(@Body({ schema: orderCreateSchema }) input: OrderCreate) {
    return this.orders.create(input);
  }

  @Get(':jobOrderId')
  @Can('read', 'JobOrder')
  get(@Param(...id) orderId: string) {
    return this.orders.get(orderId);
  }

  @Patch(':jobOrderId')
  @Can('update', 'JobOrder')
  @Audit('job_order.updated')
  update(
    @Param(...id) orderId: string,
    @Body({ schema: orderUpdateSchema }) input: OrderUpdate,
  ) {
    return this.orders.update(orderId, input);
  }
}
