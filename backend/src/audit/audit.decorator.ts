import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { AuditAction, AuditInterceptor } from './audit.interceptor.js';

export function Audit(action: string): MethodDecorator {
  return applyDecorators(
    AuditAction(action),
    UseInterceptors(AuditInterceptor),
  );
}
