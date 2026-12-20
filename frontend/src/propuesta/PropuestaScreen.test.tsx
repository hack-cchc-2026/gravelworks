import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { ItemOut } from '../api/estudio';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const PROJECT = MOCK_SEED.projectId;

/** A client whose partida 1.2 is measured, approved and included, so it can take a price. */
async function clientWithMeasuredFence() {
  const client = createMockClient({ seed: true, delayMs: 0 });
  const fence = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
  const measured = await client.estudio.reviewQuantity(PROJECT, fence.id, {
    version: 1,
    reason: 'Medido',
    reviewer: 'Ana',
    status: 'cubicado',
    scope: 'Todo el deslinde',
    quantity: '150',
    inputs: [{ name: 'largo', value: '150', unit: 'ml', method: 'documentado', evidence: { document: 'ARQ-01.dxf', locator: 'Deslinde', detail: 'x' } }],
  });
  await client.estudio.decide(PROJECT, fence.id, { version: measured.review.version, reason: 'ok', reviewer: 'Ana', approval: 'aprobado', inclusion: 'incluido' });
  return client;
}

const table = () => screen.findByRole('table');
const rowOf = (code: string) => screen.getByRole('cell', { name: code }).closest('tr') as HTMLTableRowElement;

describe('PropuestaScreen', () => {
  it('shows every partida of the study before the budget exists: «pendiente» without quantity and «—» without amounts', async () => {
    const client = createMockClient({ seed: true, delayMs: 0 });
    const count = (await client.estudio.listItems(PROJECT)).length;
    renderApp(paths.propuesta(PROJECT), { client });
    await table();
    expect(screen.getByText(`${count} partidas · 0 con cantidad · 0 valorizadas. Crea el presupuesto para asignar precios unitarios.`)).toBeInTheDocument();
    const row = rowOf('1.1');
    expect(row).toHaveTextContent('pendiente');
    expect(row).toHaveTextContent('—');
    expect(row).not.toHaveTextContent(/\b0\b/);
    expect(screen.queryByRole('button', { name: /Cerrar oferta/ })).not.toBeInTheDocument();
  });

  it('creates the budget, prices a measured partida with a new PU and shows the totals the server computed', async () => {
    const client = await clientWithMeasuredFence();
    const user = userEvent.setup();
    renderApp(paths.propuesta(PROJECT), { client });
    await table();
    await act(() => user.selectOptions(screen.getByLabelText('Moneda'), 'UF'));
    // The percentages start from the Presupuesto tab of the project (15 % and 10 % by default), not from a default of their own.
    expect(screen.getByLabelText('Gastos generales (%)')).toHaveValue('15');
    expect(screen.getByLabelText('Utilidad (%)')).toHaveValue('10');
    // A budget in UF with no PU in pesos does not need the value of the UF.
    await act(() => user.click(screen.getByRole('button', { name: 'Crear presupuesto' })));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const input = await screen.findByLabelText('Nuevo PU para 1.2 en UF');
    expect(rowOf('1.3')).toHaveTextContent('Falta decidir la inclusión');
    await act(() => user.type(input, '0,5'));
    await act(() => user.click(within(rowOf('1.2')).getByRole('button', { name: 'Usar' })));
    await waitFor(() => expect(rowOf('1.2')).toHaveTextContent('75,00 UF'));
    const totals = screen.getByLabelText('Totales del presupuesto');
    expect(totals).toHaveTextContent('Costo directo75,00 UF');
    expect(totals).toHaveTextContent('Gastos generales (15 %)11,25 UF');
    expect(screen.getByText(/Quedan \d+ pendientes para cerrar la oferta/)).toBeInTheDocument();
  });

  it('saves a budget in UF without the value of the UF, and asks for it once a PU is in pesos', async () => {
    const client = await clientWithMeasuredFence();
    const user = userEvent.setup();
    renderApp(paths.propuesta(PROJECT), { client });
    await table();
    await act(() => user.click(screen.getByRole('button', { name: 'Crear presupuesto' })));
    const input = await screen.findByLabelText('Nuevo PU para 1.2 en CLP');
    await act(() => user.type(input, '1000'));
    await act(() => user.click(within(rowOf('1.2')).getByRole('button', { name: 'Usar' })));
    await waitFor(() => expect(rowOf('1.2')).toHaveTextContent(/150\.000/));
    await act(() => user.selectOptions(screen.getByLabelText('Moneda'), 'UF'));
    await act(() => user.click(screen.getByRole('button', { name: 'Guardar parámetros' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Hay PU en otra moneda: registra el valor de la UF en pesos para convertirlos.');
    await act(() => user.type(screen.getByLabelText('Valor UF en pesos'), '39000'));
    await act(() => user.click(screen.getByRole('button', { name: 'Guardar parámetros' })));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it.each([
    ['Utilidad (%)', '7.0', '7,0', 'profit_pct', /^7(\.0+)?$/],
    ['Gastos generales (%)', '15.5', '15,5', 'general_expenses_pct', /^15\.50*$/],
    ['Gastos generales (%)', '20.0', '20,0', 'general_expenses_pct', /^20(\.0+)?$/],
  ] as const)('keeps %s typed as %s across consecutive saves, never ×10', async (label, typed, shown, field, stored) => {
    const client = createMockClient({ seed: true, delayMs: 0 });
    const user = userEvent.setup();
    renderApp(paths.propuesta(PROJECT), { client });
    await table();
    const input = () => screen.getByLabelText(label);
    await act(() => user.clear(input()));
    await act(() => user.type(input(), typed));
    await act(() => user.click(screen.getByRole('button', { name: 'Crear presupuesto' })));
    await screen.findByRole('button', { name: 'Guardar parámetros' });
    expect(input()).toHaveValue(shown);
    for (let i = 0; i < 3; i += 1) {
      await act(() => user.click(screen.getByRole('button', { name: 'Guardar parámetros' })));
      await waitFor(() => expect(input()).toHaveValue(shown));
    }
    expect((await client.propuesta.getBudget(PROJECT))?.[field]).toMatch(stored);
  });

  it('a blocked offer and a refused template read in plain words; the server text goes to the console only', async () => {
    const client = await clientWithMeasuredFence();
    await client.propuesta.saveBudget(PROJECT, { version: 0, currency: 'CLP', selections: [], notes: [] });
    vi.spyOn(client.propuesta, 'fillTemplate').mockRejectedValue(new ApiError(422, 'invalid_study', 'La moneda del presupuesto no coincide con la plantilla.'));
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const user = userEvent.setup();
    renderApp(paths.propuesta(PROJECT), { client });
    await screen.findByRole('button', { name: /Cerrar oferta/ });

    await act(() => user.type(screen.getByLabelText('Quién la cierra'), 'Roberto'));
    await act(() => user.click(screen.getByRole('button', { name: /Cerrar oferta/ })));
    expect(await screen.findByText(/La oferta todavía tiene partidas sin decidir o sin valorizar\. .*Quedan \d+ por resolver/)).toBeInTheDocument();

    await act(() => user.upload(screen.getByLabelText('Itemizado del mandante (XLSX)'), new File(['x'], 'itemizado.xlsx')));
    expect(await screen.findByText(/La plantilla no se pudo llenar/)).toBeInTheDocument();
    expect(screen.queryByText(/no coincide con la plantilla/)).not.toBeInTheDocument();
    expect(info).toHaveBeenCalledWith('[propuesta] invalid_study', 'La moneda del presupuesto no coincide con la plantilla.', {});
  });

  it('a study without an item list points to the package upload', async () => {
    renderApp(paths.propuesta(PROJECT), { mock: { estudio: { items: { [PROJECT]: [] } }, delayMs: 0 } });
    expect(await screen.findByText(/El estudio todavía no tiene itemizado/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Subir el paquete' })).toHaveAttribute('href', paths.project(PROJECT));
  });
});
