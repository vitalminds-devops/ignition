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
import type { HistoryEntry } from '#src/audit/history.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import type { DriverView } from './driver-view.js';
import {
  createDriverSchema,
  listDriversQuerySchema,
  updateDriverSchema,
} from './drivers.schemas.js';
import type {
  CreateDriverInput,
  ListDriversQuery,
  UpdateDriverInput,
} from './drivers.schemas.js';
import { DriversService } from './drivers.service.js';

const driverId = ['driverId', { schema: idSchema }] as const;

@ApiTags('Drivers')
@Controller('drivers')
export class DriversController {
  constructor(private readonly drivers: DriversService) {}

  @Get()
  @Can('read', 'Driver')
  list(
    @Query({ schema: listDriversQuerySchema }) query: ListDriversQuery,
  ): Promise<Paginated<DriverView>> {
    return this.drivers.list(query);
  }

  @Post()
  @Can('create', 'Driver')
  @Audit('driver.created')
  create(
    @Body({ schema: createDriverSchema }) input: CreateDriverInput,
  ): Promise<AuditedResult<DriverView>> {
    return this.drivers.create(input);
  }

  @Get(':driverId')
  @Can('read', 'Driver')
  get(@Param(...driverId) id: string): Promise<DriverView> {
    return this.drivers.get(id);
  }

  @Patch(':driverId')
  @Can('update', 'Driver')
  @Audit('driver.updated')
  update(
    @Param(...driverId) id: string,
    @Body({ schema: updateDriverSchema }) input: UpdateDriverInput,
  ): Promise<AuditedResult<DriverView>> {
    return this.drivers.update(id, input);
  }

  @Post(':driverId/deactivate')
  @HttpCode(200)
  @Can('update', 'Driver')
  @Audit('driver.deactivated')
  deactivate(
    @Param(...driverId) id: string,
  ): Promise<AuditedResult<DriverView>> {
    return this.drivers.deactivate(id);
  }

  @Post(':driverId/activate')
  @HttpCode(200)
  @Can('update', 'Driver')
  @Audit('driver.activated')
  activate(@Param(...driverId) id: string): Promise<AuditedResult<DriverView>> {
    return this.drivers.activate(id);
  }

  @Post(':driverId/anonymize')
  @HttpCode(200)
  @Can('manage', 'Driver')
  @Audit('driver.anonymized')
  anonymize(
    @Param(...driverId) id: string,
  ): Promise<AuditedResult<DriverView>> {
    return this.drivers.anonymize(id);
  }

  @Get(':driverId/history')
  @Can('read', 'History')
  history(
    @Param(...driverId) id: string,
    @Query({ schema: paginationQuerySchema })
    query: { page: number; pageSize: number },
  ): Promise<Paginated<HistoryEntry>> {
    return this.drivers.history(id, query);
  }
}
