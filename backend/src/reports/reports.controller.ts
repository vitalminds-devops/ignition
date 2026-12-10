import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { subject } from '@casl/ability';
import { ClsService } from 'nestjs-cls';
import { z } from 'zod';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { Can, REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { reportTypes } from '#src/authz/subjects.js';
import type { ReportType } from '#src/authz/subjects.js';
import { idSchema } from '#src/common/schemas.js';
import { ReportsService } from './reports.service.js';
import type { ReportFilters } from './report-sheets.js';
import { RawResponse } from '#src/common/route-metadata.js';

const querySchema = z
  .strictObject({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    vehicleId: idSchema.optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly cls: ClsService,
  ) {}

  @Get(':reportType/preview')
  @Header('Cache-Control', 'no-store')
  @Can('export', 'Report')
  preview(
    @Param('reportType', { schema: z.enum(reportTypes) }) type: ReportType,
    @Query({ schema: querySchema }) filters: ReportFilters,
  ) {
    return this.reports.preview(type, filters, this.canShowPersonal(type));
  }

  @Get(':reportType')
  @Header('Cache-Control', 'no-store')
  @RawResponse()
  @Can('export', 'Report')
  download(
    @Param('reportType', { schema: z.enum(reportTypes) }) type: ReportType,
    @Query({ schema: querySchema }) filters: ReportFilters,
  ) {
    const showPersonal = this.canShowPersonal(type);
    const user = this.cls.get<AuthSession>(REQUEST_SESSION).user;
    return this.reports.download(type, filters, user.id, showPersonal);
  }

  private canShowPersonal(type: ReportType) {
    const ability = this.cls.get<AppAbility>(REQUEST_ABILITY);
    if (!ability.can('export', subject('Report', { type })))
      throw new ForbiddenException();
    return ability.can('read', 'Driver', 'licenseNumber');
  }
}
