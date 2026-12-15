import { Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { RawResponse } from './route-metadata.js';
import type { Paginated } from './schemas.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const targets = [context.getHandler(), context.getClass()];
    const response = context.switchToHttp().getResponse<Response>();
    if (this.reflector.getAllAndOverride(RawResponse, targets))
      return next.handle();

    return next.handle().pipe(
      map((value: unknown) => {
        if (response.statusCode === 204) return undefined;
        if (isPaginated(value)) return { data: value.items, meta: value.meta };
        return { data: value ?? null };
      }),
    );
  }
}

function isPaginated(value: unknown): value is Paginated<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray(value.items) &&
    'meta' in value &&
    typeof value.meta === 'object' &&
    value.meta !== null &&
    'page' in value.meta &&
    'pageSize' in value.meta &&
    'totalItems' in value.meta &&
    'totalPages' in value.meta
  );
}
