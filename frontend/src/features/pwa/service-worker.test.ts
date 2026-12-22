// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './service-worker';

const BUILD = 'build-1';

function createWorker() {
  return {
    scriptURL: `https://ignition.test/sw.js?v=${BUILD}`,
    postMessage: vi.fn(),
  };
}

function stubServiceWorker(controlled: boolean) {
  const worker = createWorker();
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? worker : null,
    register: vi.fn(() => Promise.resolve({ active: worker })),
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  });
  return { worker, container };
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('registerServiceWorker', () => {
  it('asks an active worker that missed this page to claim it, then sends the pages to cache (#296)', async () => {
    const { worker, container } = stubServiceWorker(false);
    worker.postMessage.mockImplementation((message: { type: string }) => {
      if (message.type !== 'CLAIM') return;
      container.controller = worker;
      container.dispatchEvent(new Event('controllerchange'));
    });

    await registerServiceWorker(BUILD);

    expect(
      worker.postMessage.mock.calls.map(([message]) => message.type),
    ).toEqual(['CLAIM', 'CACHE_URLS']);
  });

  it('sends the pages to cache without a claim when the worker already controls the page', async () => {
    const { worker } = stubServiceWorker(true);

    await registerServiceWorker(BUILD);

    expect(worker.postMessage).toHaveBeenCalledOnce();
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CACHE_URLS' }),
    );
  });
});
