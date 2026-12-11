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
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import type { ChecklistSummary, ChecklistView } from './checklist-view.js';
import {
  completeChecklistSchema,
  createChecklistSchema,
  listChecklistsQuerySchema,
  updateChecklistSchema,
} from './checklists.schemas.js';
import type {
  CompleteChecklistInput,
  CreateChecklistInput,
  ListChecklistsQuery,
  UpdateChecklistInput,
} from './checklists.schemas.js';
import { ChecklistsService } from './checklists.service.js';
import type { NewChecklistContext } from './checklists.service.js';

const checklistId = ['checklistId', { schema: idSchema }] as const;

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
  get(@Param(...checklistId) id: string): Promise<ChecklistView> {
    return this.checklists.get(id);
  }

  @Patch(':checklistId')
  @Can('update', 'Checklist')
  @Audit('checklist.updated')
  update(
    @Param(...checklistId) id: string,
    @Body({ schema: updateChecklistSchema }) input: UpdateChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    return this.checklists.update(id, input);
  }

  @Post(':checklistId/complete')
  @HttpCode(200)
  @Can('update', 'Checklist')
  @Audit('checklist.completed')
  // Below @Audit, so a resent end trip (AC-42.5) replays the first result.
  @Idempotent()
  complete(
    @Param(...checklistId) id: string,
    @Body({ schema: completeChecklistSchema }) input: CompleteChecklistInput,
  ): Promise<AuditedResult<ChecklistView>> {
    return this.checklists.complete(id, input);
  }
}
