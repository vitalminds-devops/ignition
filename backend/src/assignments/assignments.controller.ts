import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import type { AssignmentView } from './assignment-view.js';
import {
  createAssignmentSchema,
  endAssignmentSchema,
  listAssignmentsQuerySchema,
} from './assignments.schemas.js';
import type {
  CreateAssignmentInput,
  EndAssignmentInput,
  ListAssignmentsQuery,
} from './assignments.schemas.js';
import { AssignmentsService } from './assignments.service.js';

@ApiTags('Assignments')
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @Can('read', 'Assignment')
  list(
    @Query({ schema: listAssignmentsQuerySchema }) query: ListAssignmentsQuery,
  ): Promise<Paginated<AssignmentView>> {
    return this.assignments.list(query);
  }

  @Post()
  @Can('create', 'Assignment')
  @Audit('assignment.started')
  create(
    @Body({ schema: createAssignmentSchema }) input: CreateAssignmentInput,
  ): Promise<AuditedResult<AssignmentView>> {
    return this.assignments.create(input);
  }

  @Post(':assignmentId/end')
  @HttpCode(200)
  @Can('update', 'Assignment')
  @Audit('assignment.ended')
  end(
    @Param('assignmentId', { schema: idSchema }) id: string,
    @Body({ schema: endAssignmentSchema }) input: EndAssignmentInput,
  ): Promise<AuditedResult<AssignmentView>> {
    return this.assignments.end(id, input);
  }
}
