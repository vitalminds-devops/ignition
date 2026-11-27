import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { Controller, Get, Inject, VERSION_NEUTRAL } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { appConfig } from '#src/config/app-config.js';
import { Public, RawResponse } from '#src/common/route-metadata.js';
import { PrismaClient } from '#src/generated/prisma/client.js';

interface Healthy {
  status: 'ok';
}

const healthySchema = {
  type: 'object',
  properties: { status: { type: 'string', enum: ['ok'] } },
  required: ['status'],
};

@ApiTags('Health')
@Public()
@RawResponse()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly databaseHealth: PrismaHealthIndicator,
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  @Get('live')
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOkResponse({ schema: healthySchema })
  async getLive(): Promise<Healthy> {
    await this.health.check([]);
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOkResponse({ schema: healthySchema })
  @ApiServiceUnavailableResponse({
    description: 'The service is not ready (NOT_READY)',
  })
  async getReady(): Promise<Healthy> {
    await this.health.check([
      () =>
        this.databaseHealth
          .pingCheck('database', this.prisma)
          .withTimeout(2000),
      async () => {
        const check = this.indicators.check('uploads');
        try {
          if (!(await stat(this.config.uploadsDir)).isDirectory())
            return check.down();
          await access(this.config.uploadsDir, constants.W_OK);
          return check.up();
        } catch {
          return check.down();
        }
      },
    ]);

    return { status: 'ok' };
  }
}
