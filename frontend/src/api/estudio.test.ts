import { describe, expect, it, vi } from 'vitest';
import { createMockClient } from './mock';
import { ApiError } from './errors';
import { asDecimal, decimalToNumber, type ItemOut } from './estudio';
import { createHttpEstudio } from './estudioHttp';
import { createMockEstudio } from './estudioMock';

const revisionJson = (extra: Record<string, unknown> = {}) => ({
  version: 2,
  method: 'cubicacion',
  reason: 'r',
  reviewer: 'Ana',
  created_at: '2026-12-19T00:00:00Z',
  status: 'calculado',
  quantity: '0.3000000000',
  scope: null,
  criterion: null,
  formula: 'a+b',
  formula_proposal: null,
  contributions: [],
  missing: [],
  assumptions: [],
  limitations: [],
  observations: [],
  approval: 'pendiente',
  inclusion: 'pendiente',
  inclusion_reason: null,
  ...extra,
});

const itemJson = (extra: Record<string, unknown> = {}) => ({
  id: 'i/1',
  code: '1.1',
  position: 1,
  description: 'Partida',
  unit: 'm2',
  chapter: 'Obra gruesa',
  origin: 'mandante',
  source: null,
  review: revisionJson(extra),
});

function fakeFetch(status: number, body: unknown) {
  return vi.fn(async () => new Response(body === undefined ? '' : JSON.stringify(body), { status }));
}

describe('createHttpEstudio', () => {
  it('reads the study and keeps decimals as strings', async () => {
    const fetchFn = fakeFetch(200, [itemJson()]);
    const api = createHttpEstudio({ fetchFn });
    const [item] = await api.listItems('p 1');
    expect(fetchFn).toHaveBeenCalledWith('/api/projects/p%201/study/items', expect.objectContaining({ method: 'GET' }));
    expect(item.review.quantity).toBe('0.3000000000');
  });

  it('turns a number the server sent into a string instead of rounding it', async () => {
    const api = createHttpEstudio({ fetchFn: fakeFetch(200, [itemJson({ quantity: 12.5 })]) });
    expect((await api.listItems('p'))[0].review.quantity).toBe('12.5');
  });

  it('posts a decision on the version of the partida', async () => {
    const fetchFn = fakeFetch(200, itemJson({ version: 3, approval: 'aprobado' }));
    const api = createHttpEstudio({ fetchFn });
    const decision = { version: 2, reason: 'Revisada', reviewer: 'Ana', approval: 'aprobado' as const };
    const out = await api.decide('p', 'i/1', decision);
    expect(out.review.approval).toBe('aprobado');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects/p/study/items/i%2F1/decisions');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(decision);
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('reports a version conflict as study_revision_changed with the current version', async () => {
    const api = createHttpEstudio({
      fetchFn: fakeFetch(409, { code: 'study_revision_changed', message: 'La revisión de la partida cambió.', details: { current_version: 4 } }),
    });
    const error = await api.decide('p', 'i', { version: 2, reason: 'x', reviewer: 'Ana', inclusion: 'incluido' }).catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'study_revision_changed', details: { current_version: 4 } });
  });

  it('reads the revisions and sends a quantity review with PUT', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([revisionJson({ version: 1 }), revisionJson()]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(itemJson()), { status: 200 }));
    const api = createHttpEstudio({ fetchFn });
    expect((await api.listItemRevisions('p', 'i')).map((rev) => rev.version)).toEqual([1, 2]);
    await api.reviewQuantity('p', 'i', { version: 2, reason: 'r', reviewer: 'Ana', status: 'calculado', scope: 'todo', quantity: '1.5' });
    expect(fetchFn.mock.calls[1][0]).toBe('/api/projects/p/study/items/i/quantity');
    expect(fetchFn.mock.calls[1][1].method).toBe('PUT');
  });

  it('wraps a failed connection as a network error', async () => {
    const api = createHttpEstudio({ fetchFn: vi.fn(async () => Promise.reject(new TypeError('offline'))) });
    await expect(api.listItems('p')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });

  it('keeps the publication routes off until the backend has them (G06)', async () => {
    const fetchFn = vi.fn();
    const api = createHttpEstudio({ fetchFn });
    expect(api.publicationAvailable).toBe(false);
    await expect(api.publishRevision('p', 'r')).rejects.toMatchObject({ code: 'publication_unavailable' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('decimals', () => {
  it('stay strings and are parsed only for display', () => {
    expect(asDecimal('0.1000000000')).toBe('0.1000000000');
    expect(asDecimal(null)).toBeNull();
    expect(asDecimal(Number.NaN)).toBeNull();
    expect(decimalToNumber('164.0000000000')).toBe(164);
    expect(decimalToNumber(null)).toBeNull();
    expect(decimalToNumber('')).toBeNull();
  });
});

describe('createMockEstudio', () => {
  const items = { p: [{ code: '1.1', description: 'A', unit: 'm2', chapter: 'Uno' }] };

  it('decides on the current version and opens a new one', async () => {
    const api = createMockEstudio({ items });
    const [item] = await api.listItems('p');
    expect(item.review).toMatchObject({ version: 1, method: 'importacion', approval: 'pendiente', quantity: null });
    const out = await api.decide('p', item.id, { version: 1, reason: 'Fuera de alcance', reviewer: 'Ana', inclusion: 'excluido' });
    expect(out.review).toMatchObject({ version: 2, method: 'decision', inclusion: 'excluido', inclusion_reason: 'Fuera de alcance', approval: 'pendiente' });
    expect((await api.listItemRevisions('p', item.id)).map((rev) => rev.version)).toEqual([1, 2]);
  });

  it('refuses a stale version with the current one, and approving with no quantity', async () => {
    const api = createMockEstudio({ items });
    const [item] = await api.listItems('p');
    api.bump('p', item.id);
    await expect(api.decide('p', item.id, { version: 1, reason: 'x', reviewer: 'Ana', inclusion: 'incluido' })).rejects.toMatchObject({
      status: 409,
      code: 'study_revision_changed',
      details: { current_version: 2 },
    });
    await expect(api.decide('p', item.id, { version: 2, reason: 'x', reviewer: 'Ana', approval: 'aprobado' })).rejects.toMatchObject({
      status: 422,
      code: 'invalid_study',
    });
  });

  it('publishes a cubicación as proposals, idempotently, and holds what a person reviewed', async () => {
    const client = createMockClient({ seed: true });
    const projectId = (await client.listProjects())[0].id;
    const [revision] = await client.cubicacion.listRevisions(projectId);
    const before = await client.estudio.listItems(projectId);
    expect(before).toHaveLength(71);
    expect(before[0].chapter).toBe('Obras provisionales');

    const first = await client.estudio.publishRevision(projectId, revision.id);
    expect(first.counts.published).toBe(71);
    const after = await client.estudio.listItems(projectId);
    const fence = after.find((entry) => entry.code === '1.2') as ItemOut;
    expect(fence.review).toMatchObject({ version: 2, method: 'propuesta', status: 'estimado', quantity: '164' });

    const again = await client.estudio.publishRevision(projectId, revision.id);
    expect(again.id).toBe(first.id);
    expect((await client.estudio.listItems(projectId)).find((entry) => entry.code === '1.2')?.review.version).toBe(2);
    expect(await client.estudio.getPublication(projectId, revision.id)).toMatchObject({ id: first.id });
  });
});
