import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AbilityFactory } from './ability.factory.js';
import { PoliciesGuard } from './policies.guard.js';

@Module({
  providers: [AbilityFactory, { provide: APP_GUARD, useClass: PoliciesGuard }],
  exports: [AbilityFactory],
})
export class AuthzModule {}
