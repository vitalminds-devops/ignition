import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://ignition.test';
const SCRIPT = readFileSync(
  new URL('../../../public/sw.js', import.meta.url),
  'utf8',
);
const PAGE =
  '<html><script src="/_next/static/chunks/page.js"></script></html>';

type Listener = (event: object) => void;

/** Loads public/sw.js with in-memory caches and the given network. */
function loadWorker(fetchFile: (path: string) => Promise<Response>) {
  const stores = new Map<string, Map<string, Response>>();
  const keyOf = (request: string) => new URL(request, ORIGIN).pathname;
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return Promise.resolve({
      match: (request: string) => Promise.resolve(store.get(keyOf(request))),
      put: (request: string, response: Response) => {
        store.set(keyOf(request), response);
        return Promise.resolve();
      },
      add: async (request: string) => {
        const response = await fetchFile(keyOf(request));
        if (!response.ok) throw new TypeError('Request failed');
        store.set(keyOf(request), response);
      },
    });
  };
  const listeners = new Map<string, Listener[]>();
  const self = {
    location: new URL(`${ORIGIN}/sw.js?v=build-1`),
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };
  runInNewContext(SCRIPT, {
    self,
    caches: { open },
    fetch: (request: string | { url: string }) =>
      fetchFile(keyOf(typeof request === 'string' ? request : request.url)),
    URL,
    setTimeout,
  });

  async function postMessage(data: object): Promise<void> {
    const pending: Promise<unknown>[] = [];
    const event = {
      data,
      waitUntil: (work: Promise<unknown>) => pending.push(work),
    };
    for (const listener of listeners.get('message') ?? []) listener(event);
    await Promise.all(pending);
  }
  async function visit(path: string): Promise<void> {
    const pending: Promise<unknown>[] = [];
    const event = {
      request: { url: ORIGIN + path, method: 'GET', mode: 'navigate' },
      respondWith: (work: Promise<unknown>) => pending.push(work),
      waitUntil: (work: Promise<unknown>) => pending.push(work),
    };
    for (const listener of listeners.get('fetch') ?? []) listener(event);
    // Responding adds the caching work.
    await pending[0];
    await Promise.all(pending);
  }
  const cachedPages = () => [
    ...(stores.get('ignition-pages-build-1')?.keys() ?? []),
  ];
  return { postMessage, visit, cachedPages };
}

const page = () => Promise.resolve(new Response(PAGE));
const file = () => Promise.resolve(new Response('ok'));

describe('sw.js offline pages', () => {
  it('caches the driver pages once their scripts are cached', async () => {
    const worker = loadWorker((path) =>
      path.startsWith('/m') ? page() : file(),
    );

    await worker.postMessage({ type: 'CACHE_URLS', urls: [], page: '/m' });

    expect(worker.cachedPages()).toContain('/m/outbox');
  });

  it('leaves a page uncached when its scripts could not be cached, so it is tried again (#304)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const worker = loadWorker((path) =>
      path.startsWith('/m') ? page() : Promise.reject(new TypeError('offline')),
    );

    const caching = worker.postMessage({
      type: 'CACHE_URLS',
      urls: [],
      page: '/m',
    });
    await vi.runAllTimersAsync();
    await caching;
    vi.useRealTimers();

    expect(worker.cachedPages()).toEqual([]);
  });

  it('keeps a visited page, but not with settings open over it (#429)', async () => {
    const worker = loadWorker(page);

    await worker.visit('/m?settings=account');
    expect(worker.cachedPages()).toEqual([]);
    await worker.visit('/m');
    expect(worker.cachedPages()).toEqual(['/m']);
  });
});
