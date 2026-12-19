import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

/** Runs public/sw.js against a fake worker scope and returns the handlers it registers. */
function loadWorker(options: { fetch: (request: unknown) => Promise<unknown>; cached?: Record<string, unknown>; version?: string }) {
  const source = readFileSync(path.resolve(__dirname, '..', '..', 'public', 'sw.js'), 'utf8').replace('__GW_VERSION__', options.version ?? 'v1');
  const handlers: Record<string, (event: unknown) => void> = {};
  const store = new Map<string, unknown>(Object.entries(options.cached ?? {}));
  const cache = {
    match: async (request: unknown) => store.get(typeof request === 'string' ? request : new URL((request as Request).url).pathname),
    put: async (request: Request, response: unknown) => void store.set(new URL(request.url).pathname, response),
    addAll: async () => {},
  };
  const caches = { open: async () => cache, keys: async () => [], delete: async () => true };
  const self = {
    location: { origin: 'https://gw.test' },
    addEventListener: (type: string, fn: (event: unknown) => void) => void (handlers[type] = fn),
    skipWaiting: vi.fn(),
    clients: { claim: async () => {} },
  };
  new Function('self', 'caches', 'fetch', 'Response', 'Request', 'URL', source)(self, caches, options.fetch, Response, Request, URL);
  return { handlers, self, store };
}

/** Sends a fetch event and returns what the worker answered, or undefined when it let the browser handle it. */
async function ask(worker: ReturnType<typeof loadWorker>, url: string, init: { method?: string; mode?: string } = {}) {
  let answer: Promise<Response> | undefined;
  const request = Object.assign(new Request(url, { method: init.method ?? 'GET' }), {});
  Object.defineProperty(request, 'mode', { value: init.mode ?? 'cors' });
  worker.handlers.fetch({ request, respondWith: (promise: Promise<Response>) => void (answer = promise) });
  return answer ? await answer : undefined;
}

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

describe('public/sw.js', () => {
  it('never caches /api and answers a clear 503 when there is no network', async () => {
    const worker = loadWorker({ fetch: offline, cached: { '/api/pages/p1/image': new Response('old') } });
    const response = await ask(worker, 'https://gw.test/api/pages/p1/image');
    expect(response?.status).toBe(503);
    expect(await response?.json()).toMatchObject({ code: 'offline' });
  });

  it('passes /api through to the network without storing the answer', async () => {
    const worker = loadWorker({ fetch: async () => new Response('{"ok":true}') });
    const response = await ask(worker, 'https://gw.test/api/projects');
    expect(await response?.text()).toBe('{"ok":true}');
    expect(worker.store.size).toBe(0);
  });

  it('opens the cached index on navigation with no network', async () => {
    const worker = loadWorker({ fetch: offline, cached: { '/index.html': new Response('<shell/>') } });
    const response = await ask(worker, 'https://gw.test/projects/p1', { mode: 'navigate' });
    expect(await response?.text()).toBe('<shell/>');
  });

  it('prefers the network on navigation', async () => {
    const worker = loadWorker({ fetch: async () => new Response('<fresh/>'), cached: { '/index.html': new Response('<shell/>') } });
    const response = await ask(worker, 'https://gw.test/projects', { mode: 'navigate' });
    expect(await response?.text()).toBe('<fresh/>');
  });

  it('serves files with hash from the cache first, without asking the network', async () => {
    const fetchFn = vi.fn(offline);
    const worker = loadWorker({ fetch: fetchFn, cached: { '/assets/app-abc.js': new Response('code') } });
    const response = await ask(worker, 'https://gw.test/assets/app-abc.js');
    expect(await response?.text()).toBe('code');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('keeps a lazy chunk the first time it is fetched', async () => {
    const worker = loadWorker({ fetch: async () => new Response('lazy') });
    await ask(worker, 'https://gw.test/assets/vista3d-zzz.js');
    expect(worker.store.has('/assets/vista3d-zzz.js')).toBe(true);
  });

  it('leaves other origins and non-GET requests to the browser', async () => {
    const worker = loadWorker({ fetch: offline });
    expect(await ask(worker, 'https://other.test/assets/a.js')).toBeUndefined();
    expect(await ask(worker, 'https://gw.test/api/projects', { method: 'POST' })).toBeUndefined();
  });

  it('waits for the page before taking over, and then does', () => {
    const worker = loadWorker({ fetch: offline });
    worker.handlers.message({ data: { type: 'other' } });
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
    worker.handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(worker.self.skipWaiting).toHaveBeenCalledOnce();
  });
});
