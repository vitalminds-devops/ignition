import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import { JobOrderLifecycleService } from './job-order-lifecycle.service.js';
import type { TransitionInput } from './job-order-lifecycle.service.js';
import {
  returnOrderSchema,
  reasonSchema,
  startOrderSchema,
  completeOrderSchema,
} from './job-orders.schemas.js';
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
  constructor(
    private readonly orders: JobOrdersService,
    private readonly lifecycle: JobOrderLifecycleService,
  ) {}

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

  @Post(':jobOrderId/submit')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.submit')
  submitOrder(@Param(...id) orderId: string) {
    return this.lifecycle.change(orderId, 'submit');
  }

  @Post(':jobOrderId/return')
  @HttpCode(200)
  @Can('return', 'JobOrder')
  @Audit('job_order.return')
  returnOrder(
    @Param(...id) orderId: string,
    @Body({ schema: returnOrderSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'return', input);
  }

  @Post(':jobOrderId/approve')
  @HttpCode(200)
  @Can('approve', 'JobOrder')
  @Audit('job_order.approve')
  approveOrder(@Param(...id) orderId: string) {
    return this.lifecycle.change(orderId, 'approve');
  }

  @Post(':jobOrderId/start')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.start')
  startOrder(
    @Param(...id) orderId: string,
    @Body({ schema: startOrderSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'start', input);
  }

  @Post(':jobOrderId/hold')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.hold')
  holdOrder(
    @Param(...id) orderId: string,
    @Body({ schema: reasonSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'hold', input);
  }

  @Post(':jobOrderId/resume')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.resume')
  resumeOrder(@Param(...id) orderId: string) {
    return this.lifecycle.change(orderId, 'resume');
  }

  @Post(':jobOrderId/complete')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.complete')
  completeOrder(
    @Param(...id) orderId: string,
    @Body({ schema: completeOrderSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'complete', input);
  }

  @Post(':jobOrderId/cancel')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.cancel')
  cancelOrder(
    @Param(...id) orderId: string,
    @Body({ schema: reasonSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'cancel', input);
  }

  @Get(':jobOrderId/events')
  @Can('read', 'JobOrder')
  events(@Param(...id) orderId: string) {
    return this.lifecycle.events(orderId);
  }

  @Get(':jobOrderId/history')
  @Can('read', 'JobOrder')
  history(
    @Param(...id) orderId: string,
    @Query({ schema: paginationQuerySchema })
    query: { page: number; pageSize: number },
  ) {
    return this.lifecycle.history(orderId, query);
  }
}
