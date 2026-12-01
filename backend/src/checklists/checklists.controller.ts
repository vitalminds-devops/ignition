import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import type { ChecklistSummary, ChecklistView } from './checklist-view.js';
import {
  createChecklistSchema,
  listChecklistsQuerySchema,
} from './checklists.schemas.js';
import type {
  CreateChecklistInput,
  ListChecklistsQuery,
} from './checklists.schemas.js';
import { ChecklistsService } from './checklists.service.js';
import type { NewChecklistContext } from './checklists.service.js';

@ApiTags('Checklists')
@Controller('checklists')
export class ChecklistsController {
  constructor(private readonly checklists: ChecklistsService) {}

  @Get('new-context')
  @Can('create', 'Checklist')
  newContext(): Promise<NewChecklistContext> {
    return this.checklists.newContext();
  }

  @Get()
  @Can('read', 'Checklist')
  list(
    @Query({ schema: listChecklistsQuerySchema }) query: ListChecklistsQuery,
  ): Promise<Paginated<ChecklistSummary>> {
    return this.checklists.list(query);
  }

  @Post()
  @Can('create', 'Checklist')
  @Audit('checklist.created')
  // Below @Audit, so it wraps the audited transaction and replays its result.
  @Idempotent()
  create(
    @Body({ schema: createChecklistSchema }) input: CreateChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    return this.checklists.create(input);
  }

  @Get(':checklistId')
  @Can('read', 'Checklist')
  get(
    @Param('checklistId', { schema: idSchema }) id: string,
  ): Promise<ChecklistView> {
    return this.checklists.get(id);
  }
}
