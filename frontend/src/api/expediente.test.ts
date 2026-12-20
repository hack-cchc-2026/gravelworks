import { describe, expect, it, vi } from 'vitest';
import { makeZip } from '../test/zip';
import { ApiError } from './errors';
import { toUnavailable } from './expediente';
import { createHttpExpediente } from './expedienteHttp';
import { createMockExpediente, guessCategory, readZipEntries } from './expedienteMock';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const zipFile = (members: { path: string; size?: number }[], name = 'paquete.zip') => new File([makeZip(members)], name, { type: 'application/zip' });

describe('expediente over HTTP', () => {
  it('posts the ZIP as multipart to archives:prepare and maps the unavailable members to kinds', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchFn = vi.fn(async () =>
      json(
        {
          archive_id: 'A1',
          filename: 'paquete.zip',
          file_count: 4,
          item_count: null,
          source_ids: ['S1'],
          document_ids: ['D1'],
          source_roles: { S1: 'drawing' },
          unavailable: [
            { path: 'fotos.rar', reason: 'Formato aún no procesable por el agente' },
            { path: 'itemizado.xlsx', reason: 'No se pudo importar el itemizado (KeyError)' },
            { path: 'oferta.xlsx', reason: 'Formato aún no procesable por el agente' },
            { path: 'itemizados', reason: 'Hay más de un itemizado; falta elegir cuál usar.' },
          ],
        },
        201,
      ),
    );
    const api = createHttpExpediente({ fetchFn });
    const file = zipFile([{ path: 'a.pdf' }]);
    const prepared = await api.prepareArchive('p/1', file);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects/p%2F1/study/archives:prepare');
    expect(init.method).toBe('POST');
    expect((init.body as FormData).get('file')).toBeInstanceOf(File);
    expect(prepared.unavailable).toEqual([
      { path: 'fotos.rar', kind: 'unsupported_format' },
      { path: 'itemizado.xlsx', kind: 'item_list_failed' },
      { path: 'oferta.xlsx', kind: 'unsupported_format' },
      { path: 'itemizados', kind: 'several_item_lists' },
    ]);
    expect(JSON.stringify(prepared)).not.toContain('KeyError');
    info.mockRestore();
  });

  it('lists the archives and counts the partidas of the study', async () => {
    const fetchFn = vi.fn(async (url: string) => (url.endsWith('/archives') ? json([{ id: 'A1', documents: [] }]) : json([{}, {}, {}])));
    const api = createHttpExpediente({ fetchFn: fetchFn as unknown as typeof fetch });
    expect(await api.listArchives('p1')).toEqual([{ id: 'A1', documents: [] }]);
    expect(await api.countItems('p1')).toBe(3);
    expect(fetchFn.mock.calls.map((call) => call[0])).toEqual(['/api/projects/p1/study/archives', '/api/projects/p1/study/items']);
  });

  it('turns an error body into an ApiError by code', async () => {
    const api = createHttpExpediente({ fetchFn: async () => json({ code: 'invalid_study', message: 'secret', details: {} }, 422) });
    await expect(api.listArchives('p1')).rejects.toMatchObject({ status: 422, code: 'invalid_study' });
  });
});

describe('toUnavailable', () => {
  it('logs the raw reason and never returns it', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(toUnavailable({ path: 'x.bin', reason: 'texto del servidor' })).toEqual({ path: 'x.bin', kind: 'unsupported_format' });
    expect(info).toHaveBeenCalledWith('[expediente] unavailable', 'x.bin', 'texto del servidor');
    info.mockRestore();
  });

  it('classifies by the stable code, not by the wording of the reason', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    // The reason mentions «itemizado», but the code says it is a sheet without a role.
    expect(toUnavailable({ path: 'cuadro.xlsx', code: 'unclassified_sheet', reason: 'Planilla que no parece itemizado' })).toEqual({
      path: 'cuadro.xlsx',
      kind: 'unclassified_sheet',
    });
    expect(toUnavailable({ path: 'a.xlsx', code: 'several_item_lists', reason: 'otro texto' })).toEqual({ path: 'a.xlsx', kind: 'several_item_lists' });
    expect(toUnavailable({ path: 'p.xlsx', code: 'item_list_failed', reason: 'otro texto' })).toEqual({ path: 'p.xlsx', kind: 'item_list_failed' });
    expect(toUnavailable({ path: 'x.dwg', code: 'unsupported_format' })).toEqual({ path: 'x.dwg', kind: 'unsupported_format' });
    expect(toUnavailable({ path: 'y.pdf', code: 'algo_nuevo', reason: 'itemizado' })).toEqual({ path: 'y.pdf', kind: 'preparation_failed' });
    info.mockRestore();
  });
});

describe('expediente simulation', () => {
  it('reads the real member names of a ZIP and skips folders', () => {
    const bytes = makeZip([{ path: 'planos/' , size: 0 }, { path: 'planos/ARQ-01.pdf', size: 7 }, { path: 'Itemizado oficial.xlsx' }]);
    expect(readZipEntries(bytes.buffer)).toEqual([
      { path: 'planos/ARQ-01.pdf', size: 7 },
      { path: 'Itemizado oficial.xlsx', size: 4 },
    ]);
    expect(() => readZipEntries(new Uint8Array(40).buffer)).toThrow();
  });

  it('classifies by path like the backend', () => {
    expect(guessCategory('planos/ARQ-01_Planta.pdf')).toBe('arquitectura');
    expect(guessCategory('planos/EST-02.pdf')).toBe('estructura');
    expect(guessCategory('cad/fundaciones.dxf')).toBe('referencia');
    expect(guessCategory('Presupuesto oficial.xlsx')).toBe('itemizado');
    expect(guessCategory('EETT Arquitectura.docx')).toBe('especificaciones');
    expect(guessCategory('Bases administrativas.pdf')).toBe('bases');
    expect(guessCategory('fotos.rar')).toBe('otro');
  });

  it('prepares a package with no question and keeps it for the next visit', async () => {
    const api = createMockExpediente({ itemCount: { p1: 71 } });
    const prepared = await api.prepareArchive('p1', zipFile([{ path: 'planos/ARQ-01.pdf' }, { path: 'cad/f.dxf' }, { path: 'itemizado.xlsx' }, { path: 'fotos.rar' }]));
    expect(prepared).toMatchObject({ filename: 'paquete.zip', file_count: 4, item_count: 71, unavailable: [{ path: 'fotos.rar', kind: 'unsupported_format' }] });
    expect(prepared.document_ids).toHaveLength(1);
    const [archive] = await api.listArchives('p1');
    expect(archive.documents.map((doc) => [doc.path, doc.decision])).toEqual([
      ['planos/ARQ-01.pdf', 'confirmado'],
      ['cad/f.dxf', 'confirmado'],
      ['itemizado.xlsx', 'confirmado'],
      ['fotos.rar', 'confirmado'],
    ]);
    expect(await api.listArchives('other')).toEqual([]);
  });

  it('refuses a file that is not a ZIP with a code', async () => {
    const api = createMockExpediente();
    const failure = api.prepareArchive('p1', new File(['hola'], 'falso.zip'));
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ code: 'invalid_study' });
  });
});
