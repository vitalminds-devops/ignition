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
import type { Paginated } from '#src/common/schemas.js';
import { Idempotent } from '#src/idempotency/idempotency.interceptor.js';
import type { VehicleRef } from '#src/vehicles/vehicles.service.js';
import type { CarWashView } from './car-wash-view.js';
import {
  createCarWashSchema,
  listCarWashVehicleOptionsSchema,
  listCarWashesQuerySchema,
  updateCarWashSchema,
} from './car-washes.schemas.js';
import type {
  CreateCarWashInput,
  ListCarWashVehicleOptionsQuery,
  ListCarWashesQuery,
  UpdateCarWashInput,
} from './car-washes.schemas.js';
import { CarWashesService } from './car-washes.service.js';

const carWashId = ['carWashId', { schema: idSchema }] as const;

@ApiTags('Car washes')
@Controller('car-washes')
export class CarWashesController {
  constructor(private readonly carWashes: CarWashesService) {}

  @Get()
  @Can('read', 'CarWash')
  list(
    @Query({ schema: listCarWashesQuerySchema }) query: ListCarWashesQuery,
  ): Promise<Paginated<CarWashView>> {
    return this.carWashes.list(query);
  }

  @Post()
  @Can('create', 'CarWash')
  @Audit('car_wash.created')
  // Below @Audit, so it wraps the audited transaction and replays its result.
  @Idempotent()
  create(
    @Body({ schema: createCarWashSchema }) input: CreateCarWashInput,
  ): Promise<AuditedResult<CarWashView>> {
    return this.carWashes.create(input);
  }

  @Get('vehicle-options')
  @Can('create', 'CarWash')
  vehicleOptions(
    @Query({ schema: listCarWashVehicleOptionsSchema })
    query: ListCarWashVehicleOptionsQuery,
  ): Promise<Paginated<VehicleRef>> {
    return this.carWashes.listVehicleOptions(query);
  }

  @Get(':carWashId')
  @Can('read', 'CarWash')
  get(@Param(...carWashId) id: string): Promise<CarWashView> {
    return this.carWashes.get(id);
  }

  @Patch(':carWashId')
  @Can('update', 'CarWash')
  @Audit('car_wash.updated')
  update(
    @Param(...carWashId) id: string,
    @Body({ schema: updateCarWashSchema }) input: UpdateCarWashInput,
  ): Promise<AuditedResult<CarWashView>> {
    return this.carWashes.update(id, input);
  }
}
