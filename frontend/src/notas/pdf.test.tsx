import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import type { Nota } from './model';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
});

const nota = (patch: Partial<Nota> & Pick<Nota, 'id'>): Nota => ({ section: 'generales', title: patch.id, text: 'Texto.', link: null, fromTemplate: false, ...patch });

async function openPdf() {
  renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('table');
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Más acciones' }));
  await user.click(screen.getByRole('menuitem', { name: 'Descargar PDF' }));
  return within(screen.getByRole('dialog', { name: 'Vista previa del PDF' }));
}

describe('the notes in the PDF of the presupuesto', () => {
  it('go after the summary, before the signatures, by section', async () => {
    localStorage.setItem(
      `gw:notas:${PROJECT_ID}`,
      JSON.stringify({
        items: [
          nota({ id: 'a', title: 'Validez de la oferta', text: 'Validez de 30 días.' }),
          nota({ id: 'b', section: 'tecnicas', title: 'Radier', text: 'Se asume H25.', link: { kind: 'partida', key: 'c-radier|areaNoBackouts.SM', label: 'Radier' } }),
          nota({ id: 'c', section: 'tecnicas', title: 'Vacía', text: '' }),
        ],
      }),
    );
    const dialog = await openPdf();
    const notas = within(dialog.getByRole('region', { name: 'Notas al presupuesto' }));
    expect(notas.getByRole('heading', { name: 'Notas generales' })).toBeInTheDocument();
    expect(notas.getByRole('heading', { name: 'Notas técnicas' })).toBeInTheDocument();
    expect(notas.getByText('G1')).toBeInTheDocument();
    expect(notas.getByText('T1')).toBeInTheDocument();
    expect(notas.getByText(/Validez de 30 días\./)).toBeInTheDocument();
    expect(notas.getByText(/Ver: Radier\./)).toBeInTheDocument();
    // A note without text says nothing, so it does not print.
    expect(notas.queryByText('Vacía.')).not.toBeInTheDocument();
    const summary = dialog.getByRole('table', { name: 'Resumen de la oferta' });
    const signatures = dialog.getByText('Preparado por');
    expect(summary.compareDocumentPosition(notas.getByText('G1')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notas.getByText('G1').compareDocumentPosition(signatures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('are not there when the budget has no notes', async () => {
    const dialog = await openPdf();
    expect(dialog.queryByRole('region', { name: 'Notas al presupuesto' })).not.toBeInTheDocument();
    expect(dialog.getByText('Preparado por')).toBeInTheDocument();
  });

  it('says the gastos generales come from the detail when the switch is on', async () => {
    localStorage.setItem(
      `gw:gastos:${PROJECT_ID}`,
      JSON.stringify({ useDetail: true, rows: [{ id: 'g', group: 'faenas', name: 'Faenas', quantity: 1, unit: 'gl', months: 0, price: 32400, example: false }] }),
    );
    const dialog = await openPdf();
    // 32.400 over a direct cost of 324.000 is 10 %.
    expect(dialog.getByRole('table', { name: 'Resumen de la oferta' })).toHaveTextContent('Gastos generales (GG detallado: 10 %)$32.400');
  });
});
