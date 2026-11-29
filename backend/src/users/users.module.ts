import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClsService } from 'nestjs-cls';
import { AuditModule } from '#src/audit/audit.module.js';
import { AuthModule } from '#src/auth/auth.module.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { LookupsModule } from '#src/lookups/lookups.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuthModule,
    LookupsModule,
    ThrottlerModule.forRootAsync({
      inject: [ClsService],
      useFactory: (cls: ClsService) => [
        {
          name: 'admin',
          ttl: 15 * 60 * 1_000,
          limit: 20,
          getTracker: () => cls.get<AuthSession>(REQUEST_SESSION).user.id,
        },
      ],
    }),
  ],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
