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
import { createSchema, listSchema, updateSchema } from './vendors.schemas.js';
import type { CreateInput, ListQuery, UpdateInput } from './vendors.schemas.js';
import { VendorsService } from './vendors.service.js';

@ApiTags('Vendors')
@Controller('vendors')
export class VendorsController {
  constructor(private readonly service: VendorsService) {}

  @Get()
  @Can('read', 'Vendor')
  list(@Query({ schema: listSchema }) query: ListQuery) {
    return this.service.list(query);
  }

  @Post()
  @Can('manage', 'Vendor')
  @Audit('vendor.created')
  create(@Body({ schema: createSchema }) input: CreateInput) {
    return this.service.create(input);
  }

  @Get(':vendorId')
  @Can('read', 'Vendor')
  get(@Param('vendorId', { schema: idSchema }) id: string) {
    return this.service.get(id);
  }

  @Patch(':vendorId')
  @Can('manage', 'Vendor')
  @Audit('vendor.updated')
  update(
    @Param('vendorId', { schema: idSchema }) id: string,
    @Body({ schema: updateSchema }) input: UpdateInput,
  ) {
    return this.service.update(id, input);
  }
}
