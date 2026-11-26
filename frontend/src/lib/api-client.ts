import { z } from 'zod';
import { getPublicEnv } from '@/lib/env';

const API_TIMEOUT_MS = 15_000;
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
const pageMetaSchema = z.object({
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
}

export function createApiClient(baseUrl: string): ApiClient {
  async function request(
    path: string,
    options: RequestOptions = {},
  ): Promise<Response> {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
      throw new TypeError('Expected an API path starting with a single slash');
    }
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
    headers.set('Accept', 'application/json');
    if (csrfToken && mutationMethods.has(init.method?.toUpperCase() ?? 'GET')) {
      headers.set('X-CSRF-Token', csrfToken);
    }
    if (json !== undefined) headers.set('Content-Type', 'application/json');
    const deadline = AbortSignal.timeout(API_TIMEOUT_MS);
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
  }

  return {
    async request<T>(path: string, options?: RequestOptions): Promise<T> {
      const response = await request(path, options);
      if (response.status === 204) return undefined as T;
      const result = itemEnvelope.safeParse(await readJson(response));
      if (!result.success) throw createInvalidResponseError(response);
      return result.data.data as T;
    },
    async list<T>(path: string, options?: RequestOptions): Promise<ApiPage<T>> {
      const response = await request(path, options);
      const result = listEnvelope.safeParse(await readJson(response));
      if (!result.success) throw createInvalidResponseError(response);
      return { data: result.data.data as T[], meta: result.data.meta };
    },
  };
}

export function getBrowserApi(): ReturnType<typeof createApiClient> {
  return createApiClient(getPublicEnv().NEXT_PUBLIC_API_URL);
}

async function throwApiError(response: Response): Promise<never> {
  const result = errorEnvelope.safeParse(await readJson(response));
  if (result.success) throw new ApiError(response.status, result.data.error);
  throw createInvalidResponseError(response);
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
