import { describe, expect, it, vi } from 'vitest';
import type { CreateFeedbackInput, CreateRevisionInput } from './cubicacion';
import { ApiError } from './errors';
import { createHttpClient } from './http';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function client(response: () => Response = () => json(200, [])) {
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => response());
  return { api: createHttpClient({ fetchFn: fetchFn as unknown as typeof fetch }).cubicacion, fetchFn };
}

const call = (fetchFn: ReturnType<typeof client>['fetchFn'], n = 0) => {
  const [url, init] = fetchFn.mock.calls[n];
  return { url, method: init?.method, headers: init?.headers as Record<string, string>, body: init?.body ? JSON.parse(init.body as string) : undefined };
};

describe('http client: cubicación', () => {
  it('reads the sources, the history, one revision and its feedback from the routes of spec 009', async () => {
    const { api, fetchFn } = client();
    await api.listSources('p 1');
    await api.listRevisions('p1');
    await api.getRevision('p1', 'r1');
    await api.listFeedback('p1', 'r1');
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
      '/api/projects/p%201/cubicacion-sources',
      '/api/projects/p1/cubicaciones',
      '/api/projects/p1/cubicaciones/r1',
      '/api/projects/p1/cubicaciones/r1/feedback',
    ]);
    expect(call(fetchFn).headers['Idempotency-Key']).toBeUndefined();
  });

  it('posts a revision and a feedback with their Idempotency-Key', async () => {
    const { api, fetchFn } = client(() => json(201, {}));
    const revision: CreateRevisionInput = { sources: [{ version_id: 'v1', role: 'drawing' }], scope: 'Todo' };
    const feedback: CreateFeedbackInput = { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', rationale: 'Predio 35 × 48' };
    await api.createRevision('p1', revision, 'key-1');
    await api.createFeedback('p1', 'r1', feedback, 'key-2');

    expect(call(fetchFn, 0)).toMatchObject({ url: '/api/projects/p1/cubicaciones', method: 'POST', body: revision });
    expect(call(fetchFn, 0).headers).toMatchObject({ 'Idempotency-Key': 'key-1', 'Content-Type': 'application/json' });
    expect(call(fetchFn, 1)).toMatchObject({ url: '/api/projects/p1/cubicaciones/r1/feedback', method: 'POST', body: feedback });
    expect(call(fetchFn, 1).headers['Idempotency-Key']).toBe('key-2');
  });

  it('turns a 409 into an ApiError with its code', async () => {
    const { api } = client(() => json(409, { code: 'cubicacion_busy', message: 'busy' }));
    const error = await api.createRevision('p1', { sources: [{ version_id: 'v1', role: 'drawing' }] }, 'k').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'cubicacion_busy' });
  });

  it('edits with an Idempotency-Key and no body, and closes without a key (contract 03 §2)', async () => {
    const { api, fetchFn } = client(() => json(201, {}));
    await api.editRevision('p1', 'r1', 'key-3');
    await api.closeRevision('p1', 'r 2');
    expect(call(fetchFn, 0)).toMatchObject({ url: '/api/projects/p1/cubicaciones/r1/edit', method: 'POST', body: undefined });
    expect(call(fetchFn, 0).headers['Idempotency-Key']).toBe('key-3');
    expect(call(fetchFn, 1)).toMatchObject({ url: '/api/projects/p1/cubicaciones/r%202/close', method: 'POST' });
    expect(call(fetchFn, 1).headers['Idempotency-Key']).toBeUndefined();
  });

  it('turns a 422 invalid_result on close into an ApiError', async () => {
    const { api } = client(() => json(422, { code: 'invalid_result', message: 'schema', details: { errors: [] } }));
    await expect(api.closeRevision('p1', 'r1')).rejects.toMatchObject({ status: 422, code: 'invalid_result' });
  });
});

describe('http client: takeoff scoped to a draft revision', () => {
  it('sends cubicacion_revision_id as a query on every condition and takeoff route, also when creating, never in the body', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, {}));
    const api = createHttpClient({ fetchFn: fetchFn as unknown as typeof fetch });
    const scope = { cubicacionRevisionId: 'rev 1' };
    const input = { name: 'Muro', kind: 'linear' as const };
    await api.listConditions('p1', scope);
    await api.createCondition('p1', input, scope);
    await api.updateCondition('c1', { name: 'Muro 2' }, scope);
    await api.deleteCondition('c1', scope);
    await api.getTakeoff('g1', scope);
    await api.shapesBatch('g1', { upserts: [], deletes: [] }, scope);
    const q = '?cubicacion_revision_id=rev%201';
    expect(fetchFn.mock.calls.map(([url, init]) => `${init?.method} ${url}`)).toEqual([
      `GET /api/projects/p1/conditions${q}`,
      `POST /api/projects/p1/conditions${q}`,
      `PATCH /api/conditions/c1${q}`,
      `DELETE /api/conditions/c1${q}`,
      `GET /api/pages/g1/takeoff${q}`,
      `POST /api/pages/g1/shapes:batch${q}`,
    ]);
    expect(JSON.parse(fetchFn.mock.calls[1][1]?.body as string)).toEqual(input);

    await api.listConditions('p1');
    await api.getTakeoff('g1');
    expect(fetchFn.mock.calls.slice(-2).map(([url]) => url)).toEqual(['/api/projects/p1/conditions', '/api/pages/g1/takeoff']);
  });

  it('CUB-03: reads the live manifest, retries a document and creates a revision with a partial scope and no sources', async () => {
    const { api, fetchFn } = client(() => json(200, {}));
    await api.getManifest('p 1');
    await api.retryDocument('p1', 'd/1');
    const input: CreateRevisionInput = { accept_partial: [{ document_id: 'd1', reason: 'No cambia el itemizado' }], decided_by: 'Ana' };
    await api.createRevision('p1', input, 'key-1');
    expect(call(fetchFn, 0)).toMatchObject({ url: '/api/projects/p%201/cubicacion-manifest', method: 'GET' });
    expect(call(fetchFn, 1)).toMatchObject({ url: '/api/projects/p1/study/documents/d%2F1:retry', method: 'POST' });
    expect(call(fetchFn, 2)).toMatchObject({ url: '/api/projects/p1/cubicaciones', method: 'POST', body: input });
    expect(call(fetchFn, 2).headers['Idempotency-Key']).toBe('key-1');
  });

  it.each([
    [409, 'manifest_preparing'],
    [409, 'partial_scope_required'],
    [409, 'manifest_stale'],
    [422, 'invalid_scope'],
  ])('CUB-03: reports %s %s with its details', async (status, code) => {
    const { api } = client(() => json(status, { code, message: 'x', details: { document_ids: ['d1'] } }));
    await expect(api.createRevision('p1', {}, 'k')).rejects.toMatchObject({ status, code, details: { document_ids: ['d1'] } });
  });
});
