import { ForbiddenError } from '@casl/ability';
import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { PinoLogger } from 'nestjs-pino';
import { SELF_APPROVAL_MESSAGE } from '#src/authz/role-permissions.js';
import { ApiException } from './api-error.js';
import { REQUEST_ID_HEADER } from './request-id.js';

const SAFE_ERRORS: Partial<Record<number, { code: string; message: string }>> =
  {
    400: { code: 'VALIDATION_FAILED', message: 'Some fields are invalid.' },
    401: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
    403: { code: 'FORBIDDEN', message: 'You cannot perform this action.' },
    404: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
    },
    409: {
      code: 'CONFLICT',
      message: 'The request conflicts with an existing resource.',
    },
    413: {
      code: 'VALIDATION_FAILED',
      message: 'The request body is too large.',
    },
    415: {
      code: 'VALIDATION_FAILED',
      message: 'The request format is not supported.',
    },
    422: {
      code: 'BUSINESS_RULE_VIOLATION',
      message: 'The request cannot be completed.',
    },
    429: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Try again later.',
    },
    500: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    503: { code: 'NOT_READY', message: 'The service is not ready.' },
  };

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly cls: ClsService,
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const forbidden = exception instanceof ForbiddenError;
    const response = host.switchToHttp().getResponse<Response>();
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- nestjs-cls types getId() as string, but it is undefined outside a request
    const requestId = this.cls.getId() ?? response.getHeader(REQUEST_ID_HEADER);
    const originalStatus =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const isKnownStatus =
      Object.hasOwn(SAFE_ERRORS, originalStatus) ||
      exception instanceof ApiException;
    let status = forbidden ? 403 : originalStatus;
    if (!forbidden && !isKnownStatus) status = 500;
    const error =
      exception instanceof ApiException && status < 500
        ? {
            code: exception.code,
            message: exception.message,
            details: exception.details,
          }
        : { ...SAFE_ERRORS[status], details: [] };

    if (forbidden && exception.message === SELF_APPROVAL_MESSAGE) {
      error.message = SELF_APPROVAL_MESSAGE;
    }

    if (status === 500) {
      this.logger.error(
        { requestId, stack: getStackFrames(exception) },
        'Unhandled request error',
      );
    }

    if (!response.headersSent)
      response.status(status).json({ error: { ...error, requestId } });
  }
}

function getStackFrames(error: unknown): string | undefined {
  return error instanceof Error
    ? error.stack
        ?.split('\n')
        .filter((line) => /^\s+at /.test(line))
        .join('\n')
    : undefined;
}
