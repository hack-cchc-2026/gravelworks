import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import type { GastoRow } from './model';
import { EXAMPLE_LABEL, GASTOS_TEMPLATE } from './template';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  // Radier 40,5 m² at 10.000 makes 405.000 of direct cost.
  getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
});

const row = (patch: Partial<GastoRow> & Pick<GastoRow, 'id'>): GastoRow => ({ group: 'personal', name: patch.id, quantity: 1, unit: 'mes', months: 1, price: null, example: false, ...patch });

// On a direct cost of 405.000: 1 × 2 × 50.000 = 100.000; global 30.000; 2 % of 405.000 = 8.100. Total 138.100 = 34,1 %.
const SAVED = [
  row({ id: 'Administrador', months: 2, price: 50_000 }),
  row({ id: 'Instalación', group: 'faenas', unit: 'gl', months: 0, price: 30_000 }),
  row({ id: 'Boleta', group: 'garantias', unit: '%', months: 0, price: 2 }),
];
const save = (rows: GastoRow[], useDetail = false) => localStorage.setItem(`gw:gastos:${PROJECT_ID}`, JSON.stringify({ rows, useDetail }));
const saved = () => JSON.parse(localStorage.getItem(`gw:gastos:${PROJECT_ID}`)!) as { rows: GastoRow[]; useDetail: boolean };

async function open(path = paths.gastos(PROJECT_ID)) {
  const view = renderApp(path, { client: fixtureClient() });
  await screen.findByRole('region', { name: 'Resumen de los gastos generales' });
  // The direct cost arrives with the itemizado.
  await waitFor(() => expect(screen.queryByText(/Falta el costo directo/)).not.toBeInTheDocument());
  return { ...view, user: userEvent.setup() };
}

const summary = () => within(screen.getByRole('region', { name: 'Resumen de los gastos generales' }));

describe('GastosScreen', () => {
  it('is a tab of Presupuestar, after Flujo de caja', async () => {
    await open();
    const tabs = screen.getAllByRole('link').map((link) => link.textContent);
    expect(tabs.indexOf('Gastos generales')).toBeGreaterThan(tabs.indexOf('Flujo de caja'));
  });

  it('starts empty, with the template one click away', async () => {
    await open();
    expect(screen.getByText('Todavía no hay gastos generales.')).toBeInTheDocument();
    expect(summary().getByText('Sin filas')).toBeInTheDocument();
    expect(summary().getByRole('switch', { name: 'Usar el detalle de GG en el presupuesto' })).not.toBeChecked();
  });

  it('loads the template with every value labelled as an example, and saves it', async () => {
    const { user } = await open();
    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    for (const group of ['Personal', 'Instalación de faenas', 'Garantías y seguros', 'Ensayos y laboratorio', 'Gastos de oficina central']) {
      expect(screen.getByRole('region', { name: group })).toBeInTheDocument();
    }
    expect(screen.getAllByText(EXAMPLE_LABEL)).toHaveLength(GASTOS_TEMPLATE.length);
    expect(summary().getByText(`${GASTOS_TEMPLATE.length} filas siguen con valores de ejemplo.`)).toBeInTheDocument();
    expect(saved().rows).toHaveLength(GASTOS_TEMPLATE.length);
    // The template is in pesos and does not turn the switch on by itself.
    expect(saved().useDetail).toBe(false);
  });

  it('shows the total, the share of the direct cost and the avance', async () => {
    save(SAVED);
    await open();
    expect(summary().getByText('$138.100')).toBeInTheDocument();
    expect(summary().getByText('34,1 %')).toBeInTheDocument();
    expect(summary().getByText('Costo directo $405.000')).toBeInTheDocument();
    expect(summary().getByText('3 de 3')).toBeInTheDocument();
    expect(summary().queryByText('Parcial')).not.toBeInTheDocument();
    // Each row shows its amount and each group its subtotal.
    expect(screen.getByRole('region', { name: 'Personal' })).toHaveTextContent('$100.000');
    expect(screen.getByRole('region', { name: 'Garantías y seguros' })).toHaveTextContent('8.100');
  });

  it('is partial while a row has no price, and the total leaves that row out', async () => {
    save([...SAVED, row({ id: 'Bodeguero' })]);
    await open();
    expect(summary().getByText('3 de 4')).toBeInTheDocument();
    expect(summary().getByText('Parcial')).toBeInTheDocument();
    expect(summary().getByText('Total parcial: falta el precio de alguna fila.')).toBeInTheDocument();
    expect(summary().getByText('$138.100')).toBeInTheDocument();
  });

  it('changes the total as a row is edited, and an edited example stops being one', async () => {
    save([{ ...SAVED[0]!, example: true }, SAVED[1]!]);
    const { user } = await open();
    expect(summary().getByText('$130.000')).toBeInTheDocument();
    const price = screen.getByRole('textbox', { name: 'Precio por mes de Administrador' });
    await user.clear(price);
    await user.type(price, '60000');
    expect(await summary().findByText('$150.000')).toBeInTheDocument();
    expect(saved().rows[0]).toMatchObject({ price: 60000, example: false });
    expect(screen.queryByText(EXAMPLE_LABEL)).not.toBeInTheDocument();
  });

  it('a percentage row takes the direct cost, and a cleared price goes back to «sin precio», not to zero', async () => {
    save(SAVED);
    const { user } = await open();
    const share = screen.getByRole('textbox', { name: '% del costo directo de Boleta' });
    await user.clear(share);
    expect(saved().rows[2]!.price).toBeNull();
    expect(await summary().findByText('Parcial')).toBeInTheDocument();
    await user.type(share, '1,5');
    expect(await summary().findByText(/136\.075/)).toBeInTheDocument();
    expect(saved().rows[2]!.price).toBe(1.5);
  });

  it('asks before the template meets rows that are already there', async () => {
    save(SAVED);
    const { user } = await open();
    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    expect(screen.getByText('Ya tienes 3 filas. ¿Qué hago con la plantilla?')).toBeInTheDocument();
    expect(saved().rows).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(saved().rows).toHaveLength(3);

    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Agregar al final' }));
    expect(saved().rows).toHaveLength(3 + GASTOS_TEMPLATE.length);

    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Reemplazar todo' }));
    expect(saved().rows).toHaveLength(GASTOS_TEMPLATE.length);
  });

  it('adds a row to a group without a price, and removes a row', async () => {
    save(SAVED);
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Agregar fila en ensayos y laboratorio' }));
    expect(saved().rows.at(-1)).toMatchObject({ group: 'ensayos', price: null });
    await user.click(screen.getByRole('button', { name: 'Quitar Administrador' }));
    expect(saved().rows.map((r) => r.id)).not.toContain('Administrador');
  });

  it('with the switch on, the percentage of the offer comes from the detail and the origin is visible', async () => {
    save(SAVED);
    const { user } = await open();
    await user.click(summary().getByRole('switch', { name: 'Usar el detalle de GG en el presupuesto' }));
    expect(saved().useDetail).toBe(true);
    expect(summary().getByText(/GG detallado: 34,1 %/)).toBeInTheDocument();

    await user.click(summary().getByRole('link', { name: 'míralo en Presupuesto' }));
    await screen.findByRole('table');
    const foot = within(screen.getAllByRole('rowgroup').at(-1)!);
    expect(foot.getByRole('link', { name: 'GG detallado: 34,1 %' })).toBeInTheDocument();
    // The amount of gastos generales is the total of the detail: 138.100. Utilidades are 10 % of 405.000 + 138.100.
    expect(foot.getByText('$138.100')).toBeInTheDocument();
    expect(foot.getByText('$54.310')).toBeInTheDocument();
    expect(foot.queryByRole('textbox', { name: 'Porcentaje de gastos generales' })).not.toBeInTheDocument();
  });

  it('with the switch off the presupuesto keeps its flat percentage', async () => {
    save(SAVED, false);
    renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table');
    expect(screen.getByRole('textbox', { name: 'Porcentaje de gastos generales' })).toHaveValue('15');
    expect(screen.queryByText(/GG detallado/)).not.toBeInTheDocument();
  });

  it('with the switch on but nothing to work out, the screen says why and the presupuesto keeps the flat percentage', async () => {
    save([row({ id: 'Sin precio' })], true);
    await open();
    expect(summary().getByText(/sigue con el plano/)).toBeInTheDocument();
  });

  it('the presupuesto keeps the flat percentage when the switch is on but no row has a price', async () => {
    save([row({ id: 'Sin precio' })], true);
    renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table');
    expect(screen.getByRole('textbox', { name: 'Porcentaje de gastos generales' })).toHaveValue('15');
  });
});
