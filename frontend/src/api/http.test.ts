import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { createHttpClient, type PutTransport } from './http';
import { scopedClient } from './scope';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('http client: DWG conversion', () => {
  const dwg = new File([new Uint8Array([65, 67, 49, 48, 51, 50])], 'Planta niño.dwg');

  it('posts the DWG to /cad/dwg-to-pdf with its name and returns the PDF', async () => {
    const fetchFn = vi.fn(async () => new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
    const signal = new AbortController().signal;
    const result = await createHttpClient({ fetchFn }).convertDwg(dwg, signal);

    expect(await result.text()).toBe('%PDF-1.4');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/cad/dwg-to-pdf');
    expect(init).toMatchObject({ method: 'POST', body: dwg, signal });
    expect((init.headers as Record<string, string>)['x-file-name']).toBe(encodeURIComponent('Planta niño.dwg'));
  });

  it('turns a 503, a failure and an empty answer into one error code, retryable by the queue', async () => {
    for (const fetchFn of [
      vi.fn(async () => new Response('{"code":"aps_not_configured"}', { status: 503 })),
      vi.fn(async () => new Response('{}', { status: 502 })),
      vi.fn(async () => new Response(null, { status: 200 })),
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    ]) {
      const error = await createHttpClient({ fetchFn }).convertDwg(dwg).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ code: 'dwg_conversion_failed' });
    }
  });

  it('lets an abort through as an abort', async () => {
    const fetchFn = vi.fn(async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    const error = await createHttpClient({ fetchFn }).convertDwg(dwg).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});

describe('http client', () => {
  it('calls the API on the same origin under /api', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, []));
    const api = createHttpClient({ fetchFn });
    await api.listProjects();
    expect(fetchFn).toHaveBeenCalledWith('/api/projects', expect.objectContaining({ method: 'GET' }));
  });

  it('sends JSON bodies and returns the parsed response', async () => {
    const project = { id: 'p1', name: 'Obra', created_at: '2026-12-18T00:00:00Z' };
    const fetchFn = vi.fn(async () => jsonResponse(200, project));
    const api = createHttpClient({ fetchFn });

    await expect(api.createProject('Obra')).resolves.toEqual(project);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'Obra' }));
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('turns the API error body into an ApiError', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(409, { code: 'duplicate_condition', message: 'exists', details: { name: 'Muro' } }),
    );
    const api = createHttpClient({ fetchFn });

    const error = await api.createCondition('p1', { name: 'Muro', kind: 'linear' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'duplicate_condition', details: { name: 'Muro' } });
  });

  it('reports a non-JSON failure with its status', async () => {
    const fetchFn = vi.fn(async () => new Response('<html>bad gateway</html>', { status: 502 }));
    const api = createHttpClient({ fetchFn });
    await expect(api.listProjects()).rejects.toMatchObject({ status: 502, code: 'http_error' });
  });

  it('reports a network failure as status 0', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const api = createHttpClient({ fetchFn });
    await expect(api.listProjects()).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });

  it('handles 204 without a body', async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    const api = createHttpClient({ fetchFn });
    await expect(api.deleteCondition('c1')).resolves.toBeUndefined();
    expect(fetchFn).toHaveBeenCalledWith('/api/conditions/c1', expect.objectContaining({ method: 'DELETE' }));
  });

  it('escapes ids and uses the shapes:batch route', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { shapes: [], measurements: [] }));
    const api = createHttpClient({ fetchFn });
    await api.shapesBatch('a/b', { upserts: [], deletes: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/pages/a%2Fb/shapes:batch', expect.anything());
  });

  it('PUTs the file to upload_url with the given headers and reports progress', async () => {
    const putTransport: PutTransport = vi.fn(async ({ onProgress }) => {
      onProgress?.({ loaded: 5, total: 10 });
      return { status: 200, body: '' };
    });
    const api = createHttpClient({ fetchFn: vi.fn(), putTransport });
    const file = new Blob(['0123456789'], { type: 'application/pdf' });
    const onProgress = vi.fn();

    await api.putFile(
      { source_file_id: 's1', upload_url: 'https://storage.example/signed', method: 'PUT', headers: { 'Content-Type': 'application/pdf' } },
      file,
      onProgress,
    );

    expect(putTransport).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://storage.example/signed', method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file }),
    );
    expect(onProgress).toHaveBeenCalledWith({ loaded: 5, total: 10 });
  });

  it('fails the upload when storage rejects the PUT', async () => {
    const putTransport: PutTransport = async () => ({ status: 403, body: '<Error>expired</Error>' });
    const api = createHttpClient({ fetchFn: vi.fn(), putTransport });
    await expect(
      api.putFile({ source_file_id: 's1', upload_url: 'https://storage.example/x', method: 'PUT', headers: {} }, new Blob(['x'])),
    ).rejects.toMatchObject({ status: 403 });
  });


  it('opens and closes a manual revision and binds only its takeoff and scale routes to the query parameter', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, []));
    const api = createHttpClient({ fetchFn });
    const scoped = scopedClient(api, { cubicacionRevisionId: 'draft /1' });
    await api.cubicacion.editRevision('p1', 'parent', 'once');
    await scoped.listConditions('p1');
    await scoped.createCondition('p1', { name: 'New', kind: 'count' });
    await scoped.updateCondition('c1', { name: 'Changed' });
    await scoped.deleteCondition('c1');
    await scoped.getTakeoff('a/b');
    await scoped.shapesBatch('a/b', { upserts: [], deletes: [] });
    await scoped.listPages('p1');
    await scoped.getPage('a/b');
    await scoped.setPageScale('a/b', { value: 0.5, source: 'preset' });
    await scoped.clearPageScale('a/b');
    await api.listConditions('p1');
    await api.cubicacion.closeRevision('p1', 'draft /1');
    const query = '?cubicacion_revision_id=draft%20%2F1';
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url]) => url)).toEqual([
      '/api/projects/p1/cubicaciones/parent/edit',
      '/api/projects/p1/conditions' + query,
      '/api/projects/p1/conditions' + query,
      '/api/conditions/c1' + query,
      '/api/conditions/c1' + query,
      '/api/pages/a%2Fb/takeoff' + query,
      '/api/pages/a%2Fb/shapes:batch' + query,
      '/api/projects/p1/pages' + query,
      '/api/pages/a%2Fb' + query,
      '/api/pages/a%2Fb/scale' + query,
      '/api/pages/a%2Fb/scale' + query,
      '/api/projects/p1/conditions',
      '/api/projects/p1/cubicaciones/draft%20%2F1/close',
    ]);
    expect(calls[0][1]).toMatchObject({ method: 'POST', headers: { 'Idempotency-Key': 'once' } });
    expect(JSON.parse(String(calls[2][1].body))).toEqual({ name: 'New', kind: 'count' });
    expect(calls[9][1]).toMatchObject({ method: 'PUT' });
    expect(calls[10][1]).toMatchObject({ method: 'DELETE' });
    expect(calls[12][1]).toMatchObject({ method: 'POST', headers: { Accept: 'application/json' } });
    expect((calls[12][1].headers as Record<string, string>)['Idempotency-Key']).toBeUndefined();
  });

  it('builds same-origin URLs for the image and the exports', () => {
    const api = createHttpClient({ fetchFn: vi.fn() });
    expect(api.exportCsvUrl('p1')).toBe('/api/projects/p1/export.csv');
    expect(api.exportXlsxUrl('p1')).toBe('/api/projects/p1/export.xlsx');
    expect(api.exportPdfUrl('g1')).toBe('/api/pages/g1/export.pdf');
    expect(
      api.pageImageUrl({
        id: 'g1', project_id: 'p1', page_number: 1, name: 'A-101', status: 'ready',
        width_px: 100, height_px: 100, dpi: 200, scale: null, image_url: '/api/pages/g1/image',
      }),
    ).toBe('/api/pages/g1/image');
  });
});
