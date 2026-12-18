import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ApiError, getBrowserApi } from './api-client';

const apiBase = 'https://ignition.test/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => vi.stubEnv('NEXT_PUBLIC_API_URL', apiBase));
afterEach(() => {
  vi.restoreAllMocks();
  server.resetHandlers();
  vi.unstubAllEnvs();
});
afterAll(() => server.close());

describe('API client', () => {
  it('unwraps an item envelope', async () => {
    server.use(
      http.get(`${apiBase}/vehicles/one`, () =>
        HttpResponse.json({ data: { id: 'one' } }),
      ),
    );

    await expect(
      getBrowserApi().request<{ id: string }>('/vehicles/one'),
    ).resolves.toEqual({ id: 'one' });
  });

  it('returns the list and pagination metadata', async () => {
    const page = {
      data: [{ id: 'one' }],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    };
    server.use(http.get(`${apiBase}/vehicles`, () => HttpResponse.json(page)));

    await expect(
      getBrowserApi().list<{ id: string }>('/vehicles'),
    ).resolves.toEqual(page);
  });

  it('preserves the error code, field details, status and request id', async () => {
    const error = {
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'plate', message: 'Required' }],
      requestId: 'answer-id',
    };
    server.use(
      http.post(`${apiBase}/vehicles`, () =>
        HttpResponse.json({ error }, { status: 400 }),
      ),
    );

    const result = getBrowserApi().request('/vehicles', {
      method: 'POST',
      json: {},
    });
    await expect(result).rejects.toBeInstanceOf(ApiError);
    await expect(result).rejects.toMatchObject({ ...error, status: 400 });
  });

  it('adds credentials, request id and CSRF to JSON mutations', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    server.use(
      http.post(`${apiBase}/vehicles`, async ({ request }) =>
        HttpResponse.json({
          data: {
            requestId: request.headers.get('X-Request-Id'),
            csrfToken: request.headers.get('X-CSRF-Token'),
            contentType: request.headers.get('Content-Type'),
            body: await request.json(),
          },
        }),
      ),
    );

    const result = await getBrowserApi().request('/vehicles', {
      method: 'POST',
      csrfToken: 'sample-csrf',
      json: { plate: 'TEST-001' },
    });
    expect(fetch).toHaveBeenCalledWith(
      `${apiBase}/vehicles`,
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(result).toEqual({
      csrfToken: 'sample-csrf',
      contentType: 'application/json',
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      body: { plate: 'TEST-001' },
    });
  });

  it('does not send the CSRF header on reads', async () => {
    server.use(
      http.get(`${apiBase}/vehicles/one`, ({ request }) =>
        HttpResponse.json({ data: request.headers.get('X-CSRF-Token') }),
      ),
    );

    await expect(
      getBrowserApi().request('/vehicles/one', { csrfToken: 'sample-csrf' }),
    ).resolves.toBeNull();
  });

  it('returns an empty result for 204', async () => {
    server.use(
      http.delete(
        `${apiBase}/vehicles/one`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    );

    await expect(
      getBrowserApi().request<void>('/vehicles/one', { method: 'DELETE' }),
    ).resolves.toBeUndefined();
  });

  it('reports malformed response envelopes as typed errors', async () => {
    server.use(
      http.get(`${apiBase}/vehicles/one`, () =>
        HttpResponse.json(
          { message: 'Missing data' },
          { headers: { 'X-Request-Id': 'answer-id' } },
        ),
      ),
    );

    await expect(
      getBrowserApi().request('/vehicles/one'),
    ).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 200,
      requestId: 'answer-id',
    });
  });
});
