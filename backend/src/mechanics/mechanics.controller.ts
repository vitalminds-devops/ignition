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
import { createSchema, listSchema, updateSchema } from './mechanics.schemas.js';
import type {
  CreateInput,
  ListQuery,
  UpdateInput,
} from './mechanics.schemas.js';
import { MechanicsService } from './mechanics.service.js';

@ApiTags('Mechanics')
@Controller('mechanics')
export class MechanicsController {
  constructor(private readonly service: MechanicsService) {}

  @Get()
  @Can('read', 'Mechanic')
  list(@Query({ schema: listSchema }) query: ListQuery) {
    return this.service.list(query);
  }

  @Post()
  @Can('manage', 'Mechanic')
  @Audit('mechanic.created')
  create(@Body({ schema: createSchema }) input: CreateInput) {
    return this.service.create(input);
  }

  @Get(':mechanicId')
  @Can('read', 'Mechanic')
  get(@Param('mechanicId', { schema: idSchema }) id: string) {
    return this.service.get(id);
  }

  @Patch(':mechanicId')
  @Can('manage', 'Mechanic')
  @Audit('mechanic.updated')
  update(
    @Param('mechanicId', { schema: idSchema }) id: string,
    @Body({ schema: updateSchema }) input: UpdateInput,
  ) {
    return this.service.update(id, input);
  }
}
