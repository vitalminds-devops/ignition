// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import { createApiClient, rememberTokenOwner } from './api-client';

class UploadRequest extends EventTarget {
  readonly upload = new EventTarget();
  readonly headers = new Headers();
  status = 201;
  responseText = '{"data":{"id":"synthetic-file"}}';
  withCredentials = false;
  timeout = 0;
  open = vi.fn();
  abort = vi.fn();
  getResponseHeader = vi.fn();

  setRequestHeader(name: string, value: string): void {
    this.headers.set(name, value);
  }

  send = vi.fn(() => {
    this.upload.dispatchEvent(
      new ProgressEvent('progress', {
        lengthComputable: true,
        loaded: 25,
        total: 100,
      }),
    );
    this.dispatchEvent(new Event('load'));
    this.dispatchEvent(new Event('loadend'));
  });
}

afterEach(() => vi.unstubAllGlobals());

it('uses credentialed multipart requests, CSRF, progress and the shared response envelope', async () => {
  const request = new UploadRequest();
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      constructor() {
        return request;
      }
    },
  );
  const progress = vi.fn();
  const body = new FormData();
  body.set('category', 'LICENSE_IMAGE');
  await expect(
    createApiClient('/api/v1').upload('/files', {
      body,
      csrfToken: 'fixture',
      onProgress: progress,
    }),
  ).resolves.toEqual({ id: 'synthetic-file' });
  expect(request.open).toHaveBeenCalledWith('POST', '/api/v1/files');
  expect(request.headers.get('X-CSRF-Token')).toBe('fixture');
  expect(request.headers.has('X-Request-Id')).toBe(true);
  expect(request.headers.has('Content-Type')).toBe(false);
  expect(request.withCredentials).toBe(true);
  expect(request.send).toHaveBeenCalledWith(body);
  expect(progress).toHaveBeenCalledWith(25, 100);
});

it('uploads again with the new token after the same person signs in again (TC-CSRF-02)', async () => {
  const refused = new UploadRequest();
  refused.status = 403;
  refused.responseText = JSON.stringify({
    error: {
      code: 'CSRF_TOKEN_INVALID',
      message: 'The CSRF token is invalid.',
      details: [],
      requestId: 'answer-id',
    },
  });
  const accepted = new UploadRequest();
  const requests = [refused, accepted];
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      constructor() {
        return requests.shift() ?? accepted;
      }
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        data: { user: { id: 'user-1' }, csrfToken: 'new-token' },
      }),
    ),
  );
  rememberTokenOwner('old-token', 'user-1');
  const body = new FormData();
  await expect(
    createApiClient('/api/v1').upload('/files', {
      body,
      csrfToken: 'old-token',
    }),
  ).resolves.toEqual({ id: 'synthetic-file' });
  expect(accepted.headers.get('X-CSRF-Token')).toBe('new-token');
  expect(accepted.send).toHaveBeenCalledWith(body);
});

it('uploads nothing when someone else signed in (TC-CSRF-02)', async () => {
  const send = vi.fn();
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      send = send;
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        data: { user: { id: 'user-2' }, csrfToken: 'other-token' },
      }),
    ),
  );
  rememberTokenOwner('old-token', 'user-1');
  await expect(
    createApiClient('/api/v1').upload('/files', {
      body: new FormData(),
      csrfToken: 'other-token',
    }),
  ).rejects.toThrow('Someone else is signed in');
  expect(send).not.toHaveBeenCalled();
});
