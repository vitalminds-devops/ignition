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
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import {
  createLookupSchema,
  listLookupsQuerySchema,
  reorderLookupsSchema,
  updateLookupSchema,
} from './lookups.schemas.js';
import type {
  CreateLookupInput,
  ListLookupsQuery,
  ReorderLookupsInput,
  UpdateLookupInput,
} from './lookups.schemas.js';
import { LookupsService } from './lookups.service.js';
import type { LookupView } from './lookups.service.js';

@ApiTags('Lookups')
@Controller('lookups')
export class LookupsController {
  constructor(private readonly lookups: LookupsService) {}

  @Get()
  @Can('read', 'Lookup')
  list(
    @Query({ schema: listLookupsQuerySchema }) query: ListLookupsQuery,
  ): Promise<Paginated<LookupView>> {
    return this.lookups.list(query);
  }

  @Post()
  @Can('manage', 'Lookup')
  @Audit('lookup.created')
  create(
    @Body({ schema: createLookupSchema }) input: CreateLookupInput,
  ): Promise<AuditedResult<LookupView>> {
    return this.lookups.create(input);
  }

  @Post('reorder')
  @HttpCode(200)
  @Can('manage', 'Lookup')
  reorder(@Body({ schema: reorderLookupsSchema }) input: ReorderLookupsInput) {
    return this.lookups.reorder(input);
  }

  @Patch(':lookupId')
  @Can('manage', 'Lookup')
  @Audit('lookup.updated')
  update(
    @Param('lookupId', { schema: idSchema }) lookupId: string,
    @Body({ schema: updateLookupSchema }) input: UpdateLookupInput,
  ): Promise<AuditedResult<LookupView>> {
    return this.lookups.update(lookupId, input);
  }
}
