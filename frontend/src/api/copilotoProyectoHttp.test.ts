import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { createHttpClient } from './http';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function client(response: () => Response = () => json(200, {})) {
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => response());
  return { api: createHttpClient({ fetchFn: fetchFn as unknown as typeof fetch }).copilotoProyecto, fetchFn };
}

const bodyOf = (fetchFn: ReturnType<typeof client>['fetchFn'], n: number) => JSON.parse(fetchFn.mock.calls[n][1]?.body as string);

describe('http client: copiloto of the project', () => {
  it('uses the routes of contract 05 §6', async () => {
    const { api, fetchFn } = client();
    await api.history('p 1');
    await api.send('p1', { message_id: 'm1', content: '¿Qué falta?', via: 'texto', context: { view: 'propuesta' } });
    await api.dismiss('p1', 'pr/1');
    await api.confirm('p1', 'pr1', { reviewer: 'M. Ramírez' });
    await api.reset('p1');
    expect(fetchFn.mock.calls.map(([url, init]) => `${init?.method} ${url}`)).toEqual([
      'GET /api/projects/p%201/copiloto/messages',
      'POST /api/projects/p1/copiloto/messages',
      'POST /api/projects/p1/copiloto/proposals/pr%2F1/dismiss',
      'POST /api/projects/p1/copiloto/proposals/pr1/confirm',
      'POST /api/projects/p1/copiloto/reset',
    ]);
    expect(bodyOf(fetchFn, 1)).toEqual({ message_id: 'm1', content: '¿Qué falta?', via: 'texto', context: { view: 'propuesta' } });
    expect(bodyOf(fetchFn, 3)).toEqual({ reviewer: 'M. Ramírez' });
  });

  it('sends the revision with the cubicación context', async () => {
    const { api, fetchFn } = client();
    await api.send('p1', { message_id: 'm1', content: 'hola', via: 'afinar', context: { view: 'cubicacion', revision_id: 'r1' } });
    expect(bodyOf(fetchFn, 0).context).toEqual({ view: 'cubicacion', revision_id: 'r1' });
  });

  it.each([
    [409, 'stale_version'],
    [409, 'proposal_not_pending'],
    [409, 'offer_incomplete'],
    [422, 'invalid_study'],
  ])('a confirm answered %i keeps the code %s', async (status, code) => {
    const { api } = client(() => json(status, { code, message: 'raw', details: { proposal_id: 'pr1' } }));
    const error = await api.confirm('p1', 'pr1', { reviewer: 'Ana' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, code });
  });
});
