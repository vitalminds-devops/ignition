import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

export function getRequestId(headers: IncomingHttpHeaders): string {
  const id = headers[REQUEST_ID_HEADER];
  return typeof id === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(id)
    ? id
    : randomUUID();
}
