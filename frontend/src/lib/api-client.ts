import { z } from 'zod';
import { getPublicEnv } from '@/lib/env';

const API_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const mutationMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const detailSchema = z.object({
  field: z.string(),
  message: z.string(),
  code: z.string().optional(),
});
const errorEnvelope = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(detailSchema),
    requestId: z.string(),
  }),
});
// Loose: some lists add keys such as `totals` (fuel).
const pageMetaSchema = z.looseObject({
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});
const itemEnvelope = z.object({ data: z.unknown().nonoptional() });
const listEnvelope = z.object({
  data: z.array(z.unknown()),
  meta: pageMetaSchema,
});

export type ApiErrorDetail = z.infer<typeof detailSchema>;
export type PageMeta = z.infer<typeof pageMetaSchema>;

export interface ApiPage<T> {
  data: T[];
  meta: PageMeta;
}

export class ApiError extends Error {
  readonly code: string;
  readonly details: ApiErrorDetail[];
  readonly requestId: string | undefined;

  constructor(
    readonly status: number,
    error: {
      code: string;
      message: string;
      details?: ApiErrorDetail[];
      requestId?: string;
    },
  ) {
    super(error.message);
    this.name = 'ApiError';
    this.code = error.code;
    this.details = error.details ?? [];
    this.requestId = error.requestId;
  }
}

type RequestOptions = Omit<RequestInit, 'body' | 'credentials'> & {
  csrfToken?: string;
} & ({ body?: BodyInit; json?: never } | { json?: unknown; body?: never });

interface ApiClient {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  list<T>(path: string, options?: RequestOptions): Promise<ApiPage<T>>;
  upload<T>(path: string, options: UploadOptions): Promise<T>;
}

interface UploadOptions {
  body: FormData;
  csrfToken: string;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

/**
 * The person this browser page was first loaded for, and the CSRF tokens known to be theirs.
 * Signing in or out reloads the page, so the person changes only in another tab.
 * Filled in the browser only, never on the shared server.
 */
let pageUserId: string | undefined;
const tokenOwners = new Map<string, string>();

export function rememberTokenOwner(csrfToken: string, userId: string): void {
  pageUserId ??= userId;
  tokenOwners.set(csrfToken, userId);
}

function isMutation(method = 'GET'): boolean {
  return mutationMethods.has(method.toUpperCase());
}

function validatePath(path: string): void {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    throw new TypeError('Expected an API path starting with a single slash');
  }
}

function createApiTransport(baseUrl: string) {
  return async function request(
    path: string,
    options: RequestOptions = {},
    timeout = API_TIMEOUT_MS,
  ): Promise<Response> {
    validatePath(path);
    const {
      csrfToken,
      json,
      body,
      headers: initialHeaders,
      signal,
      ...init
    } = options;
    const headers = new Headers(initialHeaders);
    if (!headers.has('X-Request-Id'))
      headers.set('X-Request-Id', crypto.randomUUID());
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (csrfToken && isMutation(init.method)) {
      headers.set('X-CSRF-Token', csrfToken);
    }
    if (json !== undefined) headers.set('Content-Type', 'application/json');
    const deadline = AbortSignal.timeout(timeout);
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      cache: init.cache ?? 'no-store',
      body: json === undefined ? body : JSON.stringify(json),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (!response.ok) await throwApiError(response);
    return response;
  };
}

export function createApiClient(baseUrl: string): ApiClient {
  const transport = createApiTransport(baseUrl);

  /**
   * Signing in again in another tab gives the browser a new session, so an open form's
   * token is refused. Sends once more with the new token, only for the same person. The
   * API refuses the token before it runs anything, so the retry can't save twice.
   * A form opened by a link after that has the new session's token, which may be someone
   * else's, so an unknown token is checked before anything is sent.
   */
  async function withCurrentToken<T>(
    csrfToken: string | undefined,
    send: (token: string | undefined) => Promise<T>,
  ): Promise<T> {
    const owner = pageUserId;
    if (!csrfToken || !owner) return send(csrfToken);
    if (tokenOwners.get(csrfToken) !== owner)
      return send(await getTokenOf(owner));
    try {
      return await send(csrfToken);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'CSRF_TOKEN_INVALID')
        throw error;
      return send(await getTokenOf(owner));
    }
  }

  /** The current session's token, or an error when someone else is signed in. */
  async function getTokenOf(owner: string): Promise<string> {
    const session = await readItem<{ user: { id: string }; csrfToken: string }>(
      await transport('/auth/me'),
    );
    if (session.user.id !== owner)
      throw new ApiError(403, {
        code: 'CSRF_TOKEN_INVALID',
        message:
          'Someone else is signed in now, so nothing was saved. In another tab, sign them out and sign in with your own account, then save again.',
      });
    tokenOwners.set(session.csrfToken, owner);
    return session.csrfToken;
  }
  const request = (path: string, options: RequestOptions = {}) =>
    isMutation(options.method)
      ? withCurrentToken(options.csrfToken, (csrfToken) =>
          transport(path, { ...options, csrfToken }),
        )
      : transport(path, options);

  async function uploadOnce<T>(
    path: string,
    { body, csrfToken, signal, onProgress }: UploadOptions,
  ): Promise<T> {
    validatePath(path);
    const response = await new Promise<Response>((resolve, reject) => {
      signal?.throwIfAborted();
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      xhr.addEventListener('loadend', () =>
        signal?.removeEventListener('abort', abort),
      );
      xhr.addEventListener('load', () => {
        if (!xhr.status) {
          reject(new TypeError('Unable to upload the file.'));
          return;
        }
        const requestId = xhr.getResponseHeader('X-Request-Id');
        resolve(
          new Response(xhr.status === 204 ? null : xhr.responseText, {
            status: xhr.status,
            headers: requestId ? { 'X-Request-Id': requestId } : undefined,
          }),
        );
      });
      xhr.addEventListener('abort', () =>
        reject(
          signal?.reason ?? new DOMException('Upload canceled.', 'AbortError'),
        ),
      );
      xhr.addEventListener('error', () =>
        reject(new TypeError('Unable to upload the file.')),
      );
      xhr.addEventListener('timeout', () =>
        reject(new DOMException('Upload timed out.', 'TimeoutError')),
      );
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded, event.total);
      });
      xhr.open('POST', baseUrl + path);
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('X-Request-Id', crypto.randomUUID());
      xhr.setRequestHeader('X-CSRF-Token', csrfToken);
      signal?.addEventListener('abort', abort, { once: true });
      xhr.send(body);
    });
    if (!response.ok) await throwApiError(response);
    return readItem<T>(response);
  }

  return {
    async request<T>(path: string, options?: RequestOptions): Promise<T> {
      const response = await request(path, options);
      if (response.status === 204) return undefined as T;
      return readItem<T>(response);
    },
    async list<T>(path: string, options?: RequestOptions): Promise<ApiPage<T>> {
      const response = await request(path, options);
      const result = listEnvelope.safeParse(await readJson(response));
      if (!result.success) throw createInvalidResponseError(response);
      return { data: result.data.data as T[], meta: result.data.meta };
    },
    upload<T>(path: string, options: UploadOptions): Promise<T> {
      return withCurrentToken(options.csrfToken, (csrfToken = '') =>
        uploadOnce<T>(path, { ...options, csrfToken }),
      );
    },
  };
}

export function getBrowserApi(): ReturnType<typeof createApiClient> {
  return createApiClient(getPublicEnv().NEXT_PUBLIC_API_URL);
}

export async function downloadFromBrowserApi(path: string): Promise<Blob> {
  const request = createApiTransport(getPublicEnv().NEXT_PUBLIC_API_URL);
  const response = await request(
    path,
    { headers: { Accept: 'application/octet-stream, application/json' } },
    120_000,
  );
  return response.blob();
}

async function throwApiError(response: Response): Promise<never> {
  const result = errorEnvelope.safeParse(await readJson(response));
  if (result.success) throw new ApiError(response.status, result.data.error);
  throw createInvalidResponseError(response);
}

async function readItem<T>(response: Response): Promise<T> {
  const result = itemEnvelope.safeParse(await readJson(response));
  if (!result.success) throw createInvalidResponseError(response);
  return result.data.data as T;
}

function createInvalidResponseError(response: Response): ApiError {
  return new ApiError(response.status, {
    code: 'INVALID_RESPONSE',
    message: 'The server returned an unexpected response.',
    requestId: response.headers.get('X-Request-Id') ?? undefined,
  });
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return undefined;
  }
}
