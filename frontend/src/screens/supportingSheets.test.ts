import { describe, expect, it } from 'vitest';
import type { Page } from '../api';
import type { LiveManifest } from '../api/cubicacion';
import { isSupportingPage, supportingPdfStems } from './supportingSheets';

const doc = (path: string, role: string | null, format: string | null) => ({ path, role, format }) as unknown as LiveManifest['documents'][number];
const manifest = (documents: LiveManifest['documents']) => ({ documents }) as unknown as LiveManifest;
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
