import type { IncomingMessage } from 'node:http';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { ConfigType } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { ClsModule } from 'nestjs-cls';
import { LoggerModule } from 'nestjs-pino';
import { ApiExceptionFilter } from '#src/common/api-exception.filter.js';
import { AuthzModule } from '#src/authz/authz.module.js';
import { AssignmentsModule } from '#src/assignments/assignments.module.js';
import { ComplianceModule } from '#src/compliance/compliance.module.js';
import { DriversModule } from '#src/drivers/drivers.module.js';
import { DashboardModule } from '#src/dashboard/dashboard.module.js';
import { CarWashesModule } from '#src/car-washes/car-washes.module.js';
import { ChecklistsModule } from '#src/checklists/checklists.module.js';
import { FuelModule } from '#src/fuel/fuel.module.js';
import { PoliciesGuard } from '#src/authz/policies.guard.js';
import { AuthModule } from '#src/auth/auth.module.js';
import {
  CsrfGuard,
  SessionGuard,
  TemporaryPasswordGuard,
} from '#src/auth/session.guards.js';
import { getRequestId } from '#src/common/request-id.js';
import { ResponseInterceptor } from '#src/common/response.interceptor.js';
import { appConfig, validateEnv } from '#src/config/app-config.js';
import { FilesModule } from '#src/files/files.module.js';
import { HealthController } from '#src/health/health.controller.js';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { JobOrdersModule } from '#src/job-orders/job-orders.module.js';
import { LookupsModule } from '#src/lookups/lookups.module.js';
import { MechanicsModule } from '#src/mechanics/mechanics.module.js';
import { VendorsModule } from '#src/vendors/vendors.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { RemindersModule } from '#src/reminders/reminders.module.js';
import { ReportsModule } from '#src/reports/reports.module.js';
import { SettingsModule } from '#src/settings/settings.module.js';
import { SparePartsModule } from '#src/spare-parts/spare-parts.module.js';
import { UsersModule } from '#src/users/users.module.js';
import { VehiclesModule } from '#src/vehicles/vehicles.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
      load: [appConfig],
    }),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (request: IncomingMessage) =>
          getRequestId(request.headers),
      },
    }),
    LoggerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (config: ConfigType<typeof appConfig>) => ({
        pinoHttp: {
          level: config.logLevel,
          transport:
            config.mode === 'development'
              ? {
                  target: 'pino-pretty',
                  options: {
                    translateTime: 'SYS:HH:MM:ss.l',
                    singleLine: true,
                    ignore:
                      'pid,hostname,context,req,res,responseTime,requestId',
                    messageFormat:
                      '{if context}[{context}] {end}' +
                      '{if res.statusCode}{req.method} {req.path} {res.statusCode} {responseTime}ms - {end}' +
                      '{msg}{if requestId} ({requestId}){end}',
                  },
                }
              : undefined,
          genReqId: (request) => getRequestId(request.headers),
          autoLogging: {
            ignore: (request) =>
              /^\/api\/health\/(live|ready)(\?|$)/.test(request.url ?? ''),
          },
          wrapSerializers: false,
          serializers: {
            req: (request: { method?: string; url?: string }) => ({
              method: request.method,
              path: request.url?.split('?')[0],
            }),
            res: (response: { statusCode: number }) => ({
              statusCode: response.statusCode,
            }),
          },
          redact: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-csrf-token"]',
            'res.headers["set-cookie"]',
            'password',
            'token',
            'req.body',
            'res.body',
          ],
          customProps: (request) => ({
            requestId: getRequestId(request.headers),
          }),
        },
      }),
    }),
    PrismaModule,
    AuthzModule,
    AuthModule,
    JobsModule,
    JobOrdersModule,
    FilesModule,
    UsersModule,
    LookupsModule,
    MechanicsModule,
    VendorsModule,
    SettingsModule,
    SparePartsModule,
    VehiclesModule,
    ComplianceModule,
    DriversModule,
    AssignmentsModule,
    FuelModule,
    ChecklistsModule,
    CarWashesModule,
    RemindersModule,
    DashboardModule,
    ReportsModule,
    TerminusModule.forRoot({ logger: false }),
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useExisting: SessionGuard },
    { provide: APP_GUARD, useExisting: TemporaryPasswordGuard },
    { provide: APP_GUARD, useExisting: CsrfGuard },
    { provide: APP_GUARD, useExisting: PoliciesGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  ],
})
export class AppModule {}
