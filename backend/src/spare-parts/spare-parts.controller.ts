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
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import {
  partCreateSchema,
  partListSchema,
  partUpdateSchema,
} from './spare-parts.schemas.js';
import type {
  PartCreate,
  PartList,
  PartUpdate,
} from './spare-parts.schemas.js';
import { SparePartsService } from './spare-parts.service.js';

const id = ['sparePartId', { schema: idSchema }] as const;

@ApiTags('SpareParts')
@Controller('spare-parts')
export class SparePartsController {
  constructor(private readonly parts: SparePartsService) {}

  @Get()
  @Can('read', 'SparePart')
  list(@Query({ schema: partListSchema }) query: PartList) {
    return this.parts.list(query);
  }

  @Post()
  @Can('create', 'SparePart')
  @Audit('spare_part.created')
  create(@Body({ schema: partCreateSchema }) input: PartCreate) {
    return this.parts.create(input);
  }

  @Get(':sparePartId')
  @Can('read', 'SparePart')
  get(@Param(...id) partId: string) {
    return this.parts.get(partId);
  }

  @Patch(':sparePartId')
  @Can('update', 'SparePart')
  @Audit('spare_part.updated')
  update(
    @Param(...id) partId: string,
    @Body({ schema: partUpdateSchema }) input: PartUpdate,
  ) {
    return this.parts.update(partId, input);
  }

  @Get(':sparePartId/history')
  @Can('read', 'SparePart')
  history(
    @Param(...id) partId: string,
    @Query({ schema: paginationQuerySchema })
    query: { page: number; pageSize: number },
  ) {
    return this.parts.history(partId, query);
  }
}
