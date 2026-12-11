import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import type { HistoryEntry } from '#src/audit/history.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import type { VehicleView } from './vehicle-view.js';
import {
  createVehicleSchema,
  historyQuerySchema,
  listVehiclesQuerySchema,
  setManualStatusSchema,
  summaryQuerySchema,
  updateVehicleSchema,
} from './vehicles.schemas.js';
import type {
  CreateVehicleInput,
  HistoryQuery,
  ListVehiclesQuery,
  SetManualStatusInput,
  SummaryQuery,
  UpdateVehicleInput,
} from './vehicles.schemas.js';
import { VehiclesService } from './vehicles.service.js';
import type { VehicleSummary } from './vehicles.service.js';

const vehicleId = ['vehicleId', { schema: idSchema }] as const;

@ApiTags('Vehicles')
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  @Can('read', 'Vehicle')
  list(
    @Query({ schema: listVehiclesQuerySchema }) query: ListVehiclesQuery,
  ): Promise<Paginated<VehicleView>> {
    return this.vehicles.list(query);
  }

  @Post()
  @Can('create', 'Vehicle')
  @Audit('vehicle.created')
  create(
    @Body({ schema: createVehicleSchema }) input: CreateVehicleInput,
  ): Promise<AuditedResult<VehicleView>> {
    return this.vehicles.create(input);
  }

  @Get(':vehicleId')
  @Can('read', 'Vehicle')
  get(@Param(...vehicleId) id: string): Promise<VehicleView> {
    return this.vehicles.get(id);
  }

  @Patch(':vehicleId')
  @Can('update', 'Vehicle')
  @Audit('vehicle.updated')
  update(
    @Param(...vehicleId) id: string,
    @Body({ schema: updateVehicleSchema }) input: UpdateVehicleInput,
  ): Promise<AuditedResult<VehicleView>> {
    return this.vehicles.update(id, input);
  }

  @Put(':vehicleId/manual-status')
  @Can('update', 'Vehicle')
  @Audit('vehicle.manual_status_set')
  setManualStatus(
    @Param(...vehicleId) id: string,
    @Body({ schema: setManualStatusSchema }) input: SetManualStatusInput,
  ): Promise<AuditedResult<VehicleView>> {
    return this.vehicles.setManualStatus(id, input);
  }

  @Delete(':vehicleId/manual-status')
  @Can('update', 'Vehicle')
  @Audit('vehicle.manual_status_cleared')
  clearManualStatus(
    @Param(...vehicleId) id: string,
  ): Promise<AuditedResult<VehicleView>> {
    return this.vehicles.clearManualStatus(id);
  }

  // Office roles only, like history: Drivers get 403 (test plan access matrix).
  @Get(':vehicleId/summary')
  @Can('read', 'History')
  summary(
    @Param(...vehicleId) id: string,
    @Query({ schema: summaryQuerySchema }) query: SummaryQuery,
  ): Promise<VehicleSummary> {
    return this.vehicles.summary(id, query);
  }

  @Get(':vehicleId/history')
  @Can('read', 'History')
  history(
    @Param(...vehicleId) id: string,
    @Query({ schema: historyQuerySchema }) query: HistoryQuery,
  ): Promise<Paginated<HistoryEntry>> {
    return this.vehicles.history(id, query);
  }
}
