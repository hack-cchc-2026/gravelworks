import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CubicacionItem, CubicacionItemStatus } from '../api/cubicacion';
import { CoverageSummary, coverageOf } from './StudyResult';
import type { StudyRow } from './studyJoin';

function row(code: string, status: CubicacionItemStatus | null, evidence: string[] = []): StudyRow {
  const item: CubicacionItem | null =
    status === null ? null : { id: code, description: code, unit: 'm2', quantity: status === 'pending' ? null : 1, status, evidence_ids: evidence };
  return { code, item, study: null, chapter: 'Obra gruesa' };
}

/** The case of the QA: Medida 0 · Calculada 8 · Estimada 54 · Pendiente 9. */
const QA_ROWS: StudyRow[] = [
  ...Array.from({ length: 8 }, (_, i) => row(`c${i}`, 'calculated', ['e1'])),
  ...Array.from({ length: 54 }, (_, i) => row(`e${i}`, 'estimated', i < 40 ? ['e2'] : [])),
  ...Array.from({ length: 7 }, (_, i) => row(`p${i}`, 'pending')),
  row('x1', null),
  row('x2', null),
];

describe('coverage of a run (INI-108)', () => {
  it('counts what got a quantity, what cites a source and the backing of each', () => {
    expect(coverageOf(QA_ROWS)).toEqual({ total: 71, covered: 62, cited: 48, verified: 8, estimated: 54, partial: 0, pending: 9 });
    expect(coverageOf([])).toEqual({ total: 0, covered: 0, cited: 0, verified: 0, estimated: 0, partial: 0, pending: 0 });
  });

  it('says first what it covered and with what backing, and still shows every count by status', () => {
    render(<CoverageSummary groups={[{ chapter: 'Obra gruesa', rows: QA_ROWS }]} />);
    const head = screen.getByText(/^Cubrió/);
    expect(head).toHaveTextContent('Cubrió 62 de 71 partidas · 48 con fuente citada');
    expect(screen.getByRole('progressbar', { name: 'Partidas cubiertas' })).toHaveAttribute('aria-valuetext', '62 de 71');
    expect(within(screen.getByRole('list', { name: 'Con qué respaldo' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '8 medidas en el plano o calculadas con una fórmula',
      '54 estimadas, con los supuestos a la vista para revisarlos',
      '9 sin cantidad todavía: falta información que se puede pedir',
    ]);
    const counts = within(screen.getByRole('list', { name: 'Partidas por status' })).getAllByRole('listitem').map((item) => item.textContent);
    expect(counts).toEqual(['Medida 0', 'Calculada 8', 'Estimada 54', 'Parcial 0', 'Pendiente 9']);
    // The head comes before the counts in the reading order.
    expect(head.compareDocumentPosition(screen.getByRole('list', { name: 'Partidas por status' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves out «con fuente citada» when nothing was covered', () => {
    render(<CoverageSummary groups={[{ chapter: 'Obra gruesa', rows: [row('p', 'pending')] }]} />);
    expect(screen.getByText(/^Cubrió/)).toHaveTextContent(/^Cubrió 0 de 1 partida$/);
  });
});
