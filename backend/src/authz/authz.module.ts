import { Module } from '@nestjs/common';
import { AbilityFactory } from './ability.factory.js';
import { PoliciesGuard } from './policies.guard.js';

@Module({
  providers: [AbilityFactory, PoliciesGuard],
  exports: [AbilityFactory, PoliciesGuard],
})
export class AuthzModule {}
