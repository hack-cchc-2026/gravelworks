// @vitest-environment node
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

  it('publishes a revision with POST …:publish and reads publications under /study', async () => {
    const publication = { id: 'pub 1', revision_id: 'r/1', status: 'published', entries: [], rejected: [], counts: { proposed: 3 } };
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(publication), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([publication]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(publication), { status: 200 }));
    const api = createHttpEstudio({ fetchFn });
    expect(await api.publishRevision('p', 'r/1')).toMatchObject({ id: 'pub 1' });
    expect(fetchFn.mock.calls[0][0]).toBe('/api/projects/p/cubicaciones/r%2F1:publish');
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ method: 'POST' });
    expect(fetchFn.mock.calls[0][1].body).toBeUndefined();
    expect(await api.listPublications('p')).toHaveLength(1);
    expect(fetchFn.mock.calls[1][0]).toBe('/api/projects/p/study/publications');
    await api.getPublication('p', 'pub 1');
    expect(fetchFn.mock.calls[2][0]).toBe('/api/projects/p/study/publications/pub%201');
  });

  it('reports the publication conflicts by code', async () => {
    for (const code of ['revision_not_completed', 'study_not_imported', 'publication_superseded', 'study_revision_changed']) {
      const api = createHttpEstudio({ fetchFn: fakeFetch(409, { code, message: 'x', details: {} }) });
      await expect(api.publishRevision('p', 'r')).rejects.toMatchObject({ status: 409, code });
    }
  });

  it('adopts a held proposal by code with {version, reason, reviewer} and keeps decimals as strings', async () => {
    const fetchFn = fakeFetch(200, itemJson({ version: 5, quantity: 166 }));
    const api = createHttpEstudio({ fetchFn });
    const body = { version: 4, reason: 'Corresponde', reviewer: 'Ana' };
    const out = await api.adoptProposal('p', 'pub', '1.2', body);
    expect(out.review.quantity).toBe('166');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects/p/study/publications/pub/proposals/1.2:adopt');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(body);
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
    expect(first.counts.proposed).toBe(71);
    expect(first).toMatchObject({ status: 'published', trigger: 'manual', revision_number: 1, rejected: [] });
    const after = await client.estudio.listItems(projectId);
    const fence = after.find((entry) => entry.code === '1.2') as ItemOut;
    expect(fence.review).toMatchObject({ version: 2, method: 'propuesta', status: 'estimado', quantity: '164' });

    const again = await client.estudio.publishRevision(projectId, revision.id);
    expect(again.id).toBe(first.id);
    expect((await client.estudio.listItems(projectId)).find((entry) => entry.code === '1.2')?.review.version).toBe(2);
    expect(await client.estudio.getPublication(projectId, first.id)).toMatchObject({ id: first.id });
    expect((await client.estudio.listPublications(projectId)).map((entry) => entry.revision_id)).toEqual([revision.id]);
  });

  it('holds a proposal over a professional review, adopts it once by code, and refuses a stale version', async () => {
    const client = createMockClient({ seed: true });
    const projectId = (await client.listProjects())[0].id;
    const [revision] = await client.cubicacion.listRevisions(projectId);
    const fence = (await client.estudio.listItems(projectId)).find((entry) => entry.code === '1.2') as ItemOut;
    await client.estudio.reviewQuantity(projectId, fence.id, { version: 1, reason: 'Medido en terreno', reviewer: 'Ana', status: 'cubicado', scope: 'Todo', quantity: '150' });

    const publication = await client.estudio.publishRevision(projectId, revision.id);
    const held = publication.entries.find((entry) => entry.code === '1.2');
    expect(held).toMatchObject({ outcome: 'held_human_revision', base_version: 2, adopted_version: null });
    expect(held?.proposal).toMatchObject({ quantity: '164' });
    expect(publication.counts.held_human_revision).toBe(1);

    await expect(client.estudio.adoptProposal(projectId, publication.id, '1.2', { version: 1, reason: 'x', reviewer: 'Ana' })).rejects.toMatchObject({
      status: 409,
      code: 'study_revision_changed',
    });
    const adopted = await client.estudio.adoptProposal(projectId, publication.id, '1.2', { version: 2, reason: 'La propuesta es mejor', reviewer: 'Ana' });
    expect(adopted.review).toMatchObject({ version: 3, method: 'cubicacion', quantity: '164', approval: 'pendiente', inclusion: 'pendiente' });
    expect((await client.estudio.getPublication(projectId, publication.id)).entries.find((entry) => entry.code === '1.2')).toMatchObject({ adopted_version: 3, adopted_by: 'Ana' });
    await expect(client.estudio.adoptProposal(projectId, publication.id, '1.2', { version: 3, reason: 'x', reviewer: 'Ana' })).rejects.toMatchObject({
      code: 'proposal_already_adopted',
    });
    await expect(client.estudio.adoptProposal(projectId, publication.id, '1.1', { version: 1, reason: 'x', reviewer: 'Ana' })).rejects.toMatchObject({ status: 404 });
  });

  it('refuses to publish an older run once a newer one was published', async () => {
    const client = createMockClient({ seed: true, cubicacion: { pollsToComplete: 1 } });
    const projectId = (await client.listProjects())[0].id;
    const [first] = await client.cubicacion.listRevisions(projectId);
    const sources = (await client.cubicacion.listSources(projectId)).filter((source) => source.status === 'ready').slice(0, 1).map((source) => ({ version_id: source.version_id, role: source.allowed_roles[0] }));
    const second = await client.cubicacion.createRevision(projectId, { sources }, 'k');
    while ((await client.cubicacion.getRevision(projectId, second.id)).status !== 'completed');
    await client.estudio.publishRevision(projectId, second.id);
    await expect(client.estudio.publishRevision(projectId, first.id)).rejects.toMatchObject({ status: 409, code: 'publication_superseded' });
  });
});
