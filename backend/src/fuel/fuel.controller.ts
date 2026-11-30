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
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import type { FuelEntryView } from './fuel-view.js';
import {
  createFuelEntrySchema,
  listFuelEntriesQuerySchema,
  updateFuelEntrySchema,
} from './fuel.schemas.js';
import type {
  CreateFuelEntryInput,
  ListFuelEntriesQuery,
  UpdateFuelEntryInput,
} from './fuel.schemas.js';
import { FuelService } from './fuel.service.js';
import type { FuelPage } from './fuel.service.js';

const fuelEntryId = ['fuelEntryId', { schema: idSchema }] as const;

@ApiTags('Fuel')
@Controller('fuel-entries')
export class FuelController {
  constructor(private readonly fuel: FuelService) {}

  @Get()
  @Can('read', 'FuelEntry')
  list(
    @Query({ schema: listFuelEntriesQuerySchema }) query: ListFuelEntriesQuery,
  ): Promise<FuelPage> {
    return this.fuel.list(query);
  }

  @Post()
  @Can('create', 'FuelEntry')
  @Audit('fuel_entry.created')
  // Below @Audit, so it wraps the audited transaction and replays its result.
  @Idempotent()
  create(
    @Body({ schema: createFuelEntrySchema }) input: CreateFuelEntryInput,
  ): Promise<AuditedResult<FuelEntryView>> {
    return this.fuel.create(input);
  }

  @Get(':fuelEntryId')
  @Can('read', 'FuelEntry')
  get(@Param(...fuelEntryId) id: string): Promise<FuelEntryView> {
    return this.fuel.get(id);
  }

  @Patch(':fuelEntryId')
  @Can('update', 'FuelEntry')
  @Audit('fuel_entry.updated')
  update(
    @Param(...fuelEntryId) id: string,
    @Body({ schema: updateFuelEntrySchema }) input: UpdateFuelEntryInput,
  ): Promise<AuditedResult<FuelEntryView>> {
    return this.fuel.update(id, input);
  }
}
