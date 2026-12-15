import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ClsService } from 'nestjs-cls';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { Can, REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { summaryQuerySchema } from '#src/vehicles/vehicles.schemas.js';
import type { SummaryQuery } from '#src/vehicles/vehicles.schemas.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Dashboard')
@Can('read', 'Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly cls: ClsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(@Query({ schema: summaryQuerySchema }) query: SummaryQuery) {
    return this.dashboard.get(
      query,
      this.cls.get<AppAbility>(REQUEST_ABILITY),
      this.cls.get<AuthSession>(REQUEST_SESSION).user,
    );
  }
}
