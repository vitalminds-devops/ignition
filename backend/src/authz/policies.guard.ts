import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import { Public } from '#src/common/route-metadata.js';
import type { Action } from './actions.js';
import type { AppAbility } from './casl-prisma.js';
import type { SubjectName } from './subjects.js';

export { Public };

export const REQUEST_ABILITY = 'ability';

const RequirePermission = Reflector.createDecorator<{
  action: Action;
  subject: SubjectName;
}>();
export const AnyUser = Reflector.createDecorator<undefined, boolean>({
  transform: () => true,
});

export function Can(
  action: Action,
  subject: SubjectName,
): ReturnType<typeof RequirePermission> {
  return RequirePermission({ action, subject });
}

@Injectable()
export class PoliciesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly cls: ClsService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const policy = getRoutePolicy(this.reflector, context);
    if (policy === 'public') return true;

    const ability = this.cls.get<AppAbility | undefined>(REQUEST_ABILITY);
    if (!ability) throw new UnauthorizedException();

    if (policy === 'any-user') return true;
    if (policy && ability.can(policy.action, policy.subject)) return true;
    throw new ForbiddenException();
  }
}

type RoutePolicy =
  { action: Action; subject: SubjectName } | 'any-user' | 'public';

export function getRoutePolicy(
  reflector: Reflector,
  context: ExecutionContext,
): RoutePolicy | undefined {
  return (
    getTargetPolicy(reflector, context.getHandler()) ??
    getTargetPolicy(reflector, context.getClass())
  );
}

function getTargetPolicy(
  reflector: Reflector,
  target: ReturnType<ExecutionContext['getHandler']>,
): RoutePolicy | undefined {
  const permission = reflector.get(RequirePermission, target);
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Reflector.get returns undefined when the target has no metadata
  if (permission) return permission;
  if (reflector.get(AnyUser, target)) return 'any-user';
  if (reflector.get(Public, target)) return 'public';
  return undefined;
}
