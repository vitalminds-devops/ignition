import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import { Can } from '#src/authz/policies.guard.js';
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import { RawResponse } from '#src/common/route-metadata.js';
import { JobOrderLifecycleService } from './job-order-lifecycle.service.js';
import type { TransitionInput } from './job-order-lifecycle.service.js';
import { JobOrderReceiptsService } from './job-order-receipts.service.js';
import { renderJobOrderPdf } from './job-order-pdf.js';
import { JobOrderPrintService } from './job-order-print.js';
import {
  approveOrderSchema,
  attachReceiptsSchema,
  changeNumberSchema,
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
  ChangeNumber,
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
    private readonly receipts: JobOrderReceiptsService,
    private readonly print: JobOrderPrintService,
  ) {}

  @Get()
  @Can('read', 'JobOrder')
  list(@Query({ schema: orderListSchema }) query: OrderList) {
    return this.orders.list(query);
  }

  @Post()
  @Can('create', 'JobOrder')
  @Audit('job_order.created')
  // Below @Audit, so it wraps the audited transaction and replays its result.
  @Idempotent()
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

  @Post(':jobOrderId/number')
  @HttpCode(200)
  @Can('update', 'JobOrder')
  @Audit('job_order.number_changed')
  changeNumber(
    @Param(...id) orderId: string,
    @Body({ schema: changeNumberSchema }) input: ChangeNumber,
  ) {
    return this.orders.changeNumber(orderId, input);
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
  approveOrder(
    @Param(...id) orderId: string,
    @Body({ schema: approveOrderSchema }) input: TransitionInput,
  ) {
    return this.lifecycle.change(orderId, 'approve', input);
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

  @Get(':jobOrderId/receipts')
  @Can('read', 'JobOrder')
  listReceipts(@Param(...id) orderId: string) {
    return this.receipts.list(orderId);
  }

  @Post(':jobOrderId/receipts')
  @Can('update', 'JobOrder')
  @Audit('job_order.receipts_attached')
  attachReceipts(
    @Param(...id) orderId: string,
    @Body({ schema: attachReceiptsSchema }) input: { fileIds: string[] },
  ) {
    return this.receipts.attach(orderId, input.fileIds);
  }

  @Delete(':jobOrderId/receipts/:receiptId')
  @Can('update', 'JobOrder')
  @HttpCode(204)
  @Audit('job_order.receipt_removed')
  removeReceipt(
    @Param(...id) orderId: string,
    @Param('receiptId', { schema: idSchema }) receiptId: string,
  ) {
    return this.receipts.remove(orderId, receiptId);
  }

  @Get(':jobOrderId/pdf')
  @Can('read', 'JobOrder')
  @RawResponse()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async pdf(@Param(...id) orderId: string) {
    const data = await this.print.load(orderId);
    return new StreamableFile(await renderJobOrderPdf(data), {
      type: 'application/pdf',
      disposition: `inline; filename="${data.number}.pdf"`,
    });
  }
}
