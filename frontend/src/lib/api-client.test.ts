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
import { ApiError, getBrowserApi, rememberTokenOwner } from './api-client';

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

  describe('after a new sign-in in another tab', () => {
    /** The API as it answers once the browser's cookie belongs to a new session. */
    function signInAgain(userId: string, isTokenStillWrong = false) {
      const saves: {
        token: string | null;
        key: string | null;
        body: unknown;
      }[] = [];
      server.use(
        http.get(`${apiBase}/auth/me`, () =>
          HttpResponse.json({
            data: { user: { id: userId }, csrfToken: 'new-token' },
          }),
        ),
        http.post(`${apiBase}/job-orders`, async ({ request }) => {
          const token = request.headers.get('X-CSRF-Token');
          saves.push({
            token,
            key: request.headers.get('Idempotency-Key'),
            body: await request.json(),
          });
          return token === 'new-token' && !isTokenStillWrong
            ? HttpResponse.json({ data: { id: 'one' } }, { status: 201 })
            : HttpResponse.json(
                {
                  error: {
                    code: 'CSRF_TOKEN_INVALID',
                    message: 'The CSRF token is invalid.',
                    details: [],
                    requestId: 'answer-id',
                  },
                },
                { status: 403 },
              );
        }),
      );
      return saves;
    }
    const save = (csrfToken: string) =>
      getBrowserApi().request('/job-orders', {
        method: 'POST',
        csrfToken,
        headers: { 'Idempotency-Key': 'one-save' },
        json: { complaint: 'Brake noise' },
      });

    it('saves once more with the new token for the same person (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saves = signInAgain('user-1');
      await expect(save('old-token')).resolves.toEqual({ id: 'one' });
      const sent = { key: 'one-save', body: { complaint: 'Brake noise' } };
      expect(saves).toEqual([
        { token: 'old-token', ...sent },
        { token: 'new-token', ...sent },
      ]);
    });

    it('sends nothing more when someone else signed in (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saves = signInAgain('user-2');
      await expect(save('old-token')).rejects.toMatchObject({
        status: 403,
        code: 'CSRF_TOKEN_INVALID',
        message: expect.stringContaining('Someone else is signed in'),
      });
      expect(saves).toHaveLength(1);
    });

    it('sends nothing more when the page’s owner is unknown (TC-CSRF-02)', async () => {
      vi.resetModules();
      const fresh = await import('./api-client');
      const saves = signInAgain('user-1');
      await expect(
        fresh.getBrowserApi().request('/job-orders', {
          method: 'POST',
          csrfToken: 'unknown-token',
          json: {},
        }),
      ).rejects.toMatchObject({ code: 'CSRF_TOKEN_INVALID' });
      expect(saves).toHaveLength(1);
    });

    it('sends nothing from a form opened by a link after someone else signed in (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saves = signInAgain('user-2');
      await expect(save('their-token')).rejects.toMatchObject({
        message: expect.stringContaining('Someone else is signed in'),
      });
      expect(saves).toHaveLength(0);
    });

    it('still sends nothing when the layout reloads for someone else (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      rememberTokenOwner('new-token', 'user-2');
      const saves = signInAgain('user-2');
      await expect(save('old-token')).rejects.toMatchObject({
        message: expect.stringContaining('Someone else is signed in'),
      });
      expect(saves).toHaveLength(1);
    });

    it('saves a form opened by a link after the session was replaced twice (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saves = signInAgain('user-1');
      await expect(save('second-token')).resolves.toEqual({ id: 'one' });
      expect(saves).toHaveLength(1);
    });

    it('retries only once (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saves = signInAgain('user-1', true);
      await expect(save('old-token')).rejects.toMatchObject({
        code: 'CSRF_TOKEN_INVALID',
      });
      expect(saves).toHaveLength(2);
    });

    it('does not repeat a save refused for another reason (TC-CSRF-02)', async () => {
      rememberTokenOwner('old-token', 'user-1');
      const saved = vi.fn(() =>
        HttpResponse.json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'Not allowed.',
              details: [],
              requestId: 'answer-id',
            },
          },
          { status: 403 },
        ),
      );
      server.use(http.post(`${apiBase}/job-orders`, saved));
      await expect(save('old-token')).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      expect(saved).toHaveBeenCalledOnce();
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
