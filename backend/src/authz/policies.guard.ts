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
    const policy =
      this.getPolicy(context.getHandler()) ??
      this.getPolicy(context.getClass());
    if (policy === 'public') return true;

    const ability = this.cls.get<AppAbility | undefined>(REQUEST_ABILITY);
    if (!ability) throw new UnauthorizedException();

    if (policy === 'any-user') return true;
    if (policy && ability.can(policy.action, policy.subject)) return true;
    throw new ForbiddenException();
  }

  private getPolicy(
    target: ReturnType<ExecutionContext['getHandler']>,
  ):
    | { action: Action; subject: SubjectName }
    | 'any-user'
    | 'public'
    | undefined {
    const permission = this.reflector.get(RequirePermission, target);
    if (permission) return permission;
    if (this.reflector.get(AnyUser, target)) return 'any-user';
    if (this.reflector.get(Public, target)) return 'public';
    return undefined;
  }
}
