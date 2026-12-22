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
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import type { DriverLicenseView } from './driver-license-view.js';
import { DriverLicensesService } from './driver-licenses.service.js';
import {
  createDriverLicenseSchema,
  updateDriverLicenseSchema,
  voidDriverLicenseSchema,
} from './drivers.schemas.js';
import type {
  CreateDriverLicenseInput,
  UpdateDriverLicenseInput,
  VoidDriverLicenseInput,
} from './drivers.schemas.js';

const driverId = ['driverId', { schema: idSchema }] as const;
const licenseId = ['licenseId', { schema: idSchema }] as const;

@ApiTags('Drivers')
@Controller()
export class DriverLicensesController {
  constructor(private readonly licenses: DriverLicensesService) {}

  @Get('drivers/:driverId/licenses')
  @Can('read', 'Driver')
  list(
    @Param(...driverId) id: string,
    @Query({ schema: paginationQuerySchema })
    query: { page: number; pageSize: number },
  ): Promise<Paginated<DriverLicenseView>> {
    return this.licenses.list(id, query);
  }

  @Post('drivers/:driverId/licenses')
  @Can('update', 'Driver')
  @Audit('driver_license.created')
  create(
    @Param(...driverId) id: string,
    @Body({ schema: createDriverLicenseSchema })
    input: CreateDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    return this.licenses.create(id, input);
  }

  @Patch('driver-licenses/:licenseId')
  @Can('update', 'Driver')
  @Audit('driver_license.updated')
  update(
    @Param(...licenseId) id: string,
    @Body({ schema: updateDriverLicenseSchema })
    input: UpdateDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    return this.licenses.update(id, input);
  }

  @Post('driver-licenses/:licenseId/void')
  @HttpCode(200)
  @Can('update', 'Driver')
  @Audit('driver_license.voided')
  void(
    @Param(...licenseId) id: string,
    @Body({ schema: voidDriverLicenseSchema }) input: VoidDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    return this.licenses.void(id, input);
  }
}
