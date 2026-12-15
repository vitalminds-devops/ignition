import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import { AuditService } from './audit.service.js';

const auditQuerySchema = paginationQuerySchema
  .extend({
    sort: z.literal('createdAt:desc').optional(),
    actorId: idSchema.optional(),
    entityId: idSchema.optional(),
    entityType: z.string().trim().min(1).max(40).optional(),
    action: z.string().trim().min(1).max(60).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type AuditQuery = z.infer<typeof auditQuerySchema>;

@ApiTags('Audit')
@Can('read', 'AuditLog')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query({ schema: auditQuerySchema }) query: AuditQuery) {
    return this.audit.list(query);
  }
}
