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
import type { PeriodView } from './compliance-view.js';
import {
  createPeriodSchema,
  listComplianceQuerySchema,
  listPeriodsQuerySchema,
  updatePeriodSchema,
  voidPeriodSchema,
} from './compliance.schemas.js';
import type {
  CreatePeriodInput,
  ListComplianceQuery,
  ListPeriodsQuery,
  UpdatePeriodInput,
  VoidPeriodInput,
} from './compliance.schemas.js';
import { ComplianceService } from './compliance.service.js';
import type { ComplianceRow } from './compliance.service.js';

@ApiTags('Compliance')
@Controller()
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  @Get('compliance')
  @Can('read', 'CompliancePeriod')
  list(
    @Query({ schema: listComplianceQuerySchema }) query: ListComplianceQuery,
  ): Promise<Paginated<ComplianceRow>> {
    return this.compliance.list(query);
  }

  @Get('vehicles/:vehicleId/compliance-periods')
  @Can('read', 'CompliancePeriod')
  listPeriods(
    @Param('vehicleId', { schema: idSchema }) vehicleId: string,
    @Query({ schema: listPeriodsQuerySchema }) query: ListPeriodsQuery,
  ): Promise<Paginated<PeriodView>> {
    return this.compliance.listPeriods(vehicleId, query);
  }

  @Post('vehicles/:vehicleId/compliance-periods')
  @Can('create', 'CompliancePeriod')
  @Audit('compliance_period.created')
  create(
    @Param('vehicleId', { schema: idSchema }) vehicleId: string,
    @Body({ schema: createPeriodSchema }) input: CreatePeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    return this.compliance.create(vehicleId, input);
  }

  @Patch('compliance-periods/:periodId')
  @Can('update', 'CompliancePeriod')
  @Audit('compliance_period.updated')
  update(
    @Param('periodId', { schema: idSchema }) periodId: string,
    @Body({ schema: updatePeriodSchema }) input: UpdatePeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    return this.compliance.update(periodId, input);
  }

  @Post('compliance-periods/:periodId/void')
  @HttpCode(200)
  @Can('void', 'CompliancePeriod')
  @Audit('compliance_period.voided')
  void(
    @Param('periodId', { schema: idSchema }) periodId: string,
    @Body({ schema: voidPeriodSchema }) input: VoidPeriodInput,
  ): Promise<AuditedResult<PeriodView>> {
    return this.compliance.void(periodId, input);
  }
}
