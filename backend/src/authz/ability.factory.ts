import { AbilityBuilder } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import { createPrismaAbility } from './casl-prisma.js';
import type { AppAbility } from './casl-prisma.js';
import { applyRoleRules } from './role-permissions.js';
import type { AbilityUser } from './role-permissions.js';

@Injectable()
export class AbilityFactory {
  createForUser(user: AbilityUser): AppAbility {
    const builder = new AbilityBuilder<AppAbility>(createPrismaAbility);
    applyRoleRules(builder, user);
    return builder.build();
  }
}
