import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { readParams } from './store';
import { DEFAULT_PARAMS } from './model';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

async function open() {
  const view = renderApp(paths.flujo(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('region', { name: 'Parámetros del flujo' });
  return { ...view, user: userEvent.setup() };
}

const tableRows = () => within(screen.getByRole('table', { name: /Flujo de caja mensual/ })).getAllByRole('row');
const cellsOf = (row: HTMLElement) => within(row).getAllByRole('cell').map((cell) => cell.textContent);

describe('FlujoScreen', () => {
  it('is a tab of Presupuestar, after Materiales', async () => {
    await open();
    const tabs = screen.getAllByRole('link').map((link) => link.textContent);
    expect(tabs.indexOf('Flujo de caja')).toBeGreaterThan(tabs.indexOf('Materiales'));
  });

  it('without a total asks for an amount by hand and says so', async () => {
    const { user } = await open();
    expect(screen.getByText(/^Falta el monto del contrato:/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descargar CSV/ })).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Monto del contrato sin IVA' }), '120000000');
    expect(await screen.findByRole('table', { name: /Flujo de caja mensual/ })).toBeInTheDocument();
    expect(screen.getByText('Monto escrito a mano.')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:flujo:${PROJECT_ID}`)!).manualAmount).toBe(120000000);
  });

  it('takes the net of the offer of Presupuesto as the contract, marked partial while rows are missing', async () => {
    // Radier 40,5 m² at 10.000 makes 405.000 of direct cost; with 15 % and 10 % the neto is 506.250 + ... see Presupuesto.
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    await open();
    expect(screen.queryByRole('textbox', { name: 'Monto del contrato sin IVA' })).not.toBeInTheDocument();
    expect(screen.getByText('Contrato parcial')).toBeInTheDocument();
    expect(screen.getByText('Total parcial')).toBeInTheDocument();
    // 405.000 + 15 % (60.750) + 10 % of 465.750 (46.575) = 512.325; IVA 19 % = 97.342 (rounded).
    expect(screen.getAllByText('$512.325').length).toBeGreaterThan(0);
    expect(screen.getByText('$97.342')).toBeInTheDocument();
    expect(screen.getByText('$609.667')).toBeInTheDocument();
  });

  it('says where the amount comes from, and lets the person use another one and go back to the budget', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    const { user } = await open();
    const toggle = screen.getByRole('switch', { name: 'Usar otro monto' });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/Sale de Presupuesto: \$512\.325/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Monto del contrato sin IVA' })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toBeChecked();
    // It starts from the amount of the budget, so the flow does not jump.
    const amount = screen.getByRole('textbox', { name: 'Monto del contrato sin IVA' });
    expect(amount).toHaveValue('512.325');
    expect(screen.getByText(/Monto escrito a mano\. El presupuesto da \$512\.325/)).toBeInTheDocument();

    await user.clear(amount);
    await user.type(amount, '600000');
    expect(await screen.findByText('Monto escrito a mano. Presupuesto: $512.325.')).toBeInTheDocument();
    expect(screen.getByText('Contrato')).toBeInTheDocument();
    expect(screen.queryByText('Contrato parcial')).not.toBeInTheDocument();
    expect(screen.queryByText('Total parcial')).not.toBeInTheDocument();
    expect(tableRows().at(-1) && cellsOf(tableRows().at(-1)!).at(-1)).toBe('$600.000');
    expect(JSON.parse(localStorage.getItem(`gw:flujo:${PROJECT_ID}`)!)).toMatchObject({ useManual: true, manualAmount: 600000 });

    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(screen.queryByRole('textbox', { name: 'Monto del contrato sin IVA' })).not.toBeInTheDocument();
    expect(screen.getByText('Contrato parcial')).toBeInTheDocument();
    expect(cellsOf(tableRows().at(-1)!).at(-1)).toBe('$512.325');
  });

  it('has no switch while the budget has no total: the amount is typed', async () => {
    await open();
    expect(screen.queryByRole('switch', { name: 'Usar otro monto' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Monto del contrato sin IVA' })).toBeInTheDocument();
  });

  it('keeps one visible action in the head and the rest in the ⋮, like the other tabs', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    const { user } = await open();
    const actions = within(screen.getByTestId('project-actions'));
    expect(actions.getByRole('button', { name: /Descargar CSV/ })).toBeEnabled();
    const menu = await openMenu(user, 'Más acciones', screen.getByTestId('project-actions'));
    expect(within(menu).getByRole('menuitem', { name: 'Ver Presupuesto' })).toBeInTheDocument();

    await user.click(within(menu).getByRole('menuitem', { name: 'Restablecer parámetros' }));
    expect(JSON.parse(localStorage.getItem(`gw:flujo:${PROJECT_ID}`)!).months).toBe(12);
  });

  it('lists the months, closes the table at the contract and saves the parameters', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    const { user } = await open();
    // Start, 12 months and the month the retention comes back, plus the header and the totals.
    expect(tableRows()).toHaveLength(1 + 1 + 12 + 1 + 1);
    const totals = cellsOf(tableRows().at(-1)!);
    expect(totals.at(-2)).toBe('$512.325');
    expect(totals.at(-1)).toBe('$512.325');

    const months = screen.getByRole('textbox', { name: 'Plazo en meses' });
    await user.clear(months);
    await user.type(months, '6');
    await waitFor(() => expect(tableRows()).toHaveLength(1 + 1 + 6 + 1 + 1));
    expect(JSON.parse(localStorage.getItem(`gw:flujo:${PROJECT_ID}`)!).months).toBe(6);

    await user.click(screen.getByRole('button', { name: 'Lineal' }));
    expect(screen.getByRole('button', { name: 'Lineal' })).toHaveAttribute('aria-pressed', 'true');
    expect(cellsOf(tableRows()[2]!)[1]).toBe('16,7 %');
  });

  it('refuses a plazo that is not a whole number and keeps the saved one', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    const { user } = await open();
    const months = screen.getByRole('textbox', { name: 'Plazo en meses' });
    await user.clear(months);
    await user.type(months, '2,5');
    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe un número entero entre 1 y 120.');
    expect(JSON.parse(localStorage.getItem(`gw:flujo:${PROJECT_ID}`) ?? '{}').months ?? 12).not.toBe(2.5);
  });

  it('describes the chart for assistive technology and shows a legend', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    await open();
    const chart = screen.getByRole('img', { name: /Flujo de caja de 14 pagos/ });
    expect(chart).toHaveAccessibleName(/llega a \$512\.325/);
    expect(screen.getByText('Acumulado', { selector: '.gw-flujo__legend span' })).toBeInTheDocument();
  });
});

describe('readParams', () => {
  it('goes back to the defaults for anything that does not look right', () => {
    expect(readParams(null)).toBe(DEFAULT_PARAMS);
    expect(readParams('no json')).toBe(DEFAULT_PARAMS);
    const read = readParams(JSON.stringify({ months: 0, advancePercent: 120, retentionPercent: 'x', returnAfter: -2, curve: 'otra', manualAmount: -5 }));
    expect(read).toEqual(DEFAULT_PARAMS);
  });

  it('keeps the valid values', () => {
    const read = readParams(JSON.stringify({ months: 18, advancePercent: 20, retentionPercent: 10, retentionCapPercent: 3, returnAfter: 2, curve: 'linear', manualAmount: 5000, useManual: true }));
    expect(read).toEqual({ months: 18, advancePercent: 20, retentionPercent: 10, retentionCapPercent: 3, returnAfter: 2, curve: 'linear', manualAmount: 5000, useManual: true });
  });
});
