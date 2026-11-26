import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ClsService } from 'nestjs-cls';
import { describe, expect, it } from 'vitest';
import { AbilityFactory } from './ability.factory.js';
import {
  AnyUser,
  Can,
  PoliciesGuard,
  Public,
  REQUEST_ABILITY,
} from './policies.guard.js';

@Public()
class PublicController {
  index(): void {}

  @Can('read', 'AuditLog')
  audit(): void {}
}

class ProtectedController {
  @AnyUser()
  me(): void {}

  @Can('read', 'AuditLog')
  audit(): void {}

  undeclared(): void {}
}

const cls = new ClsService(new AsyncLocalStorage());
const guard = new PoliciesGuard(new Reflector(), cls);
const factory = new AbilityFactory();

describe('PoliciesGuard', () => {
  it('allows a public handler without a request ability', () => {
    expect(
      guard.canActivate(
        new ExecutionContextHost(
          [],
          PublicController,
          PublicController.prototype.index,
        ),
      ),
    ).toBe(true);
  });

  it('lets a permission on the handler override class-level public access', () => {
    const context = new ExecutionContextHost(
      [],
      PublicController,
      PublicController.prototype.audit,
    );
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('rejects a signed-out request to an any-user route', () => {
    expect(() => guard.canActivate(protectedContext('me'))).toThrow(
      UnauthorizedException,
    );
  });

  it('allows a signed-in user on an any-user route', () => {
    expect(asViewer(() => guard.canActivate(protectedContext('me')))).toBe(
      true,
    );
  });

  it('rejects a signed-in user when the handler declares no permission', () => {
    expect(() =>
      asViewer(() => guard.canActivate(protectedContext('undeclared'))),
    ).toThrow(ForbiddenException);
  });

  it('enforces a declared permission', () => {
    expect(() =>
      asViewer(() => guard.canActivate(protectedContext('audit'))),
    ).toThrow(ForbiddenException);
    const allowed = cls.run(() => {
      cls.set(
        REQUEST_ABILITY,
        factory.createForUser({
          id: 'test-admin',
          role: 'ADMIN',
          isActive: true,
          canApproveJobOrders: false,
        }),
      );
      return guard.canActivate(protectedContext('audit'));
    });
    expect(allowed).toBe(true);
  });
});

function protectedContext(
  handler: keyof ProtectedController,
): ExecutionContextHost {
  return new ExecutionContextHost(
    [],
    ProtectedController,
    ProtectedController.prototype[handler],
  );
}

function asViewer<T>(run: () => T): T {
  return cls.run(() => {
    cls.set(
      REQUEST_ABILITY,
      factory.createForUser({
        id: 'test-viewer',
        role: 'VIEWER',
        isActive: true,
        canApproveJobOrders: false,
      }),
    );
    return run();
  });
}
