import { HttpException } from '@nestjs/common';

export interface ErrorDetail {
  field: string;
  message: string;
  code?: string;
}

export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    body: { message: string; details?: ErrorDetail[] },
  ) {
    super(body.message, status);
    this.details = body.details ?? [];
  }

  readonly details: ErrorDetail[];
}
