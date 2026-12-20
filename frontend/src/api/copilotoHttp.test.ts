import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { createHttpClient } from './http';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function client(response: () => Response = () => json(200, {})) {
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => response());
  return { api: createHttpClient({ fetchFn: fetchFn as unknown as typeof fetch }).copiloto, fetchFn };
}

const call = (fetchFn: ReturnType<typeof client>['fetchFn'], n = 0) => {
  const [url, init] = fetchFn.mock.calls[n];
  return { url, method: init?.method, headers: init?.headers as Record<string, string>, body: init?.body ? JSON.parse(init.body as string) : undefined };
};

describe('http client: copiloto', () => {
  it('uses the routes of spec 012 §4 under the revision', async () => {
    const { api, fetchFn } = client();
    await api.history('p 1', 'r1');
    await api.send('p1', 'r1', { message_id: 'm1', content: '¿Cómo va?', via: 'afinar' });
    await api.dismiss('p1', 'r1', 'pr/1');
    await api.reset('p1', 'r1');
    expect(fetchFn.mock.calls.map(([url, init]) => `${init?.method} ${url}`)).toEqual([
      'GET /api/projects/p%201/cubicaciones/r1/copiloto/messages',
      'POST /api/projects/p1/cubicaciones/r1/copiloto/messages',
      'POST /api/projects/p1/cubicaciones/r1/copiloto/proposals/pr%2F1/dismiss',
      'POST /api/projects/p1/cubicaciones/r1/copiloto/reset',
    ]);
    expect(call(fetchFn, 1).body).toEqual({ message_id: 'm1', content: '¿Cómo va?', via: 'afinar' });
    expect(call(fetchFn, 1).headers['Content-Type']).toBe('application/json');
  });

  it.each([
    [409, 'copilot_busy'],
    [409, 'message_conflict'],
    [503, 'copiloto_unavailable'],
  ])('turns a %i into an ApiError with code %s', async (status, code) => {
    const { api } = client(() => json(status, { code, message: 'raw server text' }));
    const error = await api.send('p1', 'r1', { message_id: 'm1', content: 'hola' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, code });
  });

  it('a request that never reaches the server is a network error', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('offline');
    });
    const api = createHttpClient({ fetchFn: fetchFn as unknown as typeof fetch }).copiloto;
    await expect(api.history('p1', 'r1')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });
});
