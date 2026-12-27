import { Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, lastValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { AuditService } from './audit.service.js';
import type { AuditEvent } from './audit.service.js';

export const AuditAction = Reflector.createDecorator<string>();

export interface AuditedResult<T> {
  value: T;
  audit: Omit<AuditEvent, 'action'>;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<AuditedResult<unknown>>,
  ): Observable<unknown> {
    const action = this.reflector.get(AuditAction, context.getHandler());
    if (!action) throw new Error('The audited route must declare an action.');

    return defer(() =>
      this.audit.runInTransaction(async (tx) => {
        const result = await lastValueFrom(next.handle());
        await this.audit.record(tx, { ...result.audit, action });
        await this.audit.runBeforeCommit(tx, result.value);
        return result.value;
      }),
    );
  }
}
