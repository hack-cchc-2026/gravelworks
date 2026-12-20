import { describe, expect, it } from 'vitest';
import type { Page } from '../api';
import type { LiveManifest, ManifestDocument } from '../api/cubicacion';
import type { PackagePlan } from '../cubicacion/packagePlan';
import { isSupportingPage, manifestReadyPageCount, readyDxfDocuments, sheetsEmptyState, supportingPdfStems } from './supportingSheets';

const doc = (
  path: string,
  role: ManifestDocument['role'],
  format: string | null,
  extra: Partial<ManifestDocument> = {},
): ManifestDocument =>
  ({
    document_id: `doc-${path}`,
    archive_id: 'arch-1',
    path,
    format,
    category: null,
    discipline: null,
    decision: 'confirmado',
    role,
    tool: format === 'dxf' ? 'leer_cad' : 'inspect_page',
    size_bytes: 100,
    sha256: null,
    version: 1,
    state: 'ready',
    supported: true,
    reason: null,
    source_file_id: null,
    pages: null,
    ...extra,
  }) as ManifestDocument;

const manifest = (documents: ManifestDocument[], state: LiveManifest['state'] = 'ready') =>
  ({ state, documents }) as unknown as LiveManifest;
const page = (name: string) => ({ name }) as Page;

describe('supporting PDFs', () => {
  it('takes the stems of the supporting PDFs only', () => {
    const stems = supportingPdfStems(
      manifest([
        doc('A/04_Ficha_y_Memorias_A.pdf', 'supporting_document', 'pdf'),
        doc('A/planos/ARQ-01.pdf', 'drawing', 'pdf'),
        doc('A/planos/ARQ-01.dxf', 'drawing', 'dxf'),
        doc('A/01_Presupuesto.xlsx', 'item_list', 'xlsx'),
      ]),
    );
    expect(stems).toEqual(['04_Ficha_y_Memorias_A']);
  });

  it('hides the pages made from those PDFs and keeps the plan pages', () => {
    const stems = ['04_Ficha_y_Memorias_A'];
    expect(isSupportingPage(page('04_Ficha_y_Memorias_A-page-1'), stems)).toBe(true);
    expect(isSupportingPage(page('ARQ-01_Planta_Tipo-page-1'), stems)).toBe(false);
  });

  it('has no stems without a manifest', () => {
    expect(supportingPdfStems(null)).toEqual([]);
  });
});

describe('sheetsEmptyState', () => {
  it('detects ready DXF plans in the manifest and ignores macOS archive noise', () => {
    const dxf = doc('planos/ARQ-01.dxf', 'drawing', 'dxf');
    const noise = doc('__MACOSX/planos/._ARQ-01.dxf', 'drawing', 'dxf');
    const live = manifest([dxf, noise]);
    expect(readyDxfDocuments(live)).toEqual([dxf]);
    expect(sheetsEmptyState(live, undefined)).toEqual({ kind: 'dxf', dxfs: [dxf], count: 1 });
  });

  it('reports preparing when a ZIP has queued or preparing documents and no ready DXFs', () => {
    const live = manifest([doc('planos/ARQ-01.pdf', 'drawing', 'pdf', { state: 'preparing' })], 'preparing');
    expect(sheetsEmptyState(live, undefined)).toEqual({ kind: 'preparing', count: 1 });
  });

  it('falls back to legacy package plans when manifest is absent', () => {
    const plan = {
      entries: [
        { key: 'd1', name: 'cad/planta.dxf', category: 'referencia', revision: null, archive: { id: 'a1', filename: 'p.zip', created_at: '' }, state: 'text' },
      ],
      sources: [],
      documentIds: ['d1'],
      included: [],
      excluded: [],
      itemLists: [],
      processing: 0,
    } satisfies PackagePlan;
    expect(sheetsEmptyState(null, plan)).toEqual({ kind: 'dxf', dxfs: [], count: 1 });
  });

  it('returns empty when there are no plans in the manifest or package', () => {
    expect(sheetsEmptyState(null, undefined)).toEqual({ kind: 'empty' });
    expect(sheetsEmptyState(manifest([], 'empty'), undefined)).toEqual({ kind: 'empty' });
  });

  it('counts ready pages reported by the manifest', () => {
    const live = manifest([
      doc('planos/A.pdf', 'drawing', 'pdf', { pages: { total: 3, ready: 2, failed: 0 } }),
      doc('__MACOSX/._A.pdf', 'drawing', 'pdf', { pages: { total: 1, ready: 1, failed: 0 } }),
    ]);
    expect(manifestReadyPageCount(live)).toBe(2);
  });
});
