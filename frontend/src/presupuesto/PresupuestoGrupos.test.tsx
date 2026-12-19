import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { setMaterialesStore } from '../materiales/store';
import { renderApp } from '../test/utils';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setMaterialesStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const view = renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('table');
  return { ...view, user: userEvent.setup() };
}

const groupRow = (label: string) => {
  const toggle = screen.getByRole('button', { name: new RegExp(`^${label}`) });
  return toggle.closest('tr') as HTMLElement;
};

describe('subtotals by group', () => {
  it('shows the subtotal of each element on its head, partial while a row has no price', async () => {
    // Radier 40,50 m² at 8.000 is 324.000 (complete); Muro has a price only for its length: 100 m at 1.000.
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
    getPriceStore().set(PROJECT_ID, 'c-muro', 'lineLength.LM', 1000);
    await open();

    const fundaciones = within(groupRow('Fundaciones'));
    expect(fundaciones.getByText('$324.000')).toBeInTheDocument();
    expect(fundaciones.queryByText('parcial')).not.toBeInTheDocument();

    const muros = within(groupRow('Muros'));
    expect(muros.getByText('$100.000')).toBeInTheDocument();
    expect(muros.getByText('parcial')).toBeInTheDocument();

    // Cielo is pending: its group has no priced row, so it shows no amount (never a zero).
    const otros = within(groupRow('Otros'));
    expect(otros.getByText('—')).toBeInTheDocument();
    expect(otros.queryByText('$0')).not.toBeInTheDocument();
  });

  it('folds and unfolds a group, and remembers it for the project', async () => {
    const { user, unmount } = await open();
    const toggle = screen.getByRole('button', { name: /^Muros/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Muro perimetral · Largo')).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Muro perimetral · Largo')).not.toBeInTheDocument();
    // The subtotal stays on the head and the other groups stay open.
    expect(screen.getByText('Radier')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:plegado:${PROJECT_ID}`) ?? '{}')).toEqual({ presupuesto: ['muros'] });
    unmount();

    renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table');
    expect(screen.getByRole('button', { name: /^Muros/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Muro perimetral · Largo')).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /^Muros/ }));
    expect(screen.getByText('Muro perimetral · Largo')).toBeInTheDocument();
  });

  it('numbers the rows in the order the groups show them', async () => {
    await open();
    const body = screen.getAllByRole('row').filter((row) => row.querySelector('.gw-presupuesto__index'));
    expect(body.map((row) => [row.querySelector('.gw-presupuesto__index')?.textContent, within(row).getByRole('rowheader').firstChild?.textContent])).toEqual([
      ['1', 'Radier'],
      ['2', 'Muro perimetral · Largo'],
      ['3', 'Muro perimetral · Superficie (una cara)'],
      ['4', 'Cielo'],
    ]);
  });
});

describe('PDF of the presupuesto', () => {
  async function openPdf(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Descargar PDF' }));
    return screen.getByRole('dialog', { name: 'Vista previa del PDF' });
  }

  it('opens the printable view with the cover, totals with and without IVA, and the partial warning', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
    const { user } = await open();
    const dialog = within(await openPdf(user));

    expect(dialog.getByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' })).toBeInTheDocument();
    expect(dialog.getByText('Presupuesto de la oferta')).toBeInTheDocument();
    // 324.000 + GG 48.600 + utilidades 37.260 = neto 409.860; IVA 77.873; total 487.733.
    const figures = within(dialog.getByRole('region', { name: 'Portada' }));
    expect(figures.getByText('Total sin IVA').nextSibling).toHaveTextContent('$409.860');
    expect(figures.getByText('Total parcial con IVA').nextSibling).toHaveTextContent('$487.733');
    expect(figures.getByRole('note')).toHaveTextContent('Este presupuesto es parcial. Faltan 3 filas por incluir.');

    // The table is grouped, with a subtotal per group, and ends with the signature lines.
    const table = within(dialog.getByRole('region', { name: 'Presupuesto' }));
    expect(table.getByText('Fundaciones').closest('tr')).toHaveTextContent('$324.000');
    expect(table.getByText('Preparado por')).toBeInTheDocument();
    expect(table.getByText('Revisado por')).toBeInTheDocument();
    expect(table.getByRole('table', { name: 'Resumen de la oferta' })).toHaveTextContent('Total parcial$487.733');
  });

  it('keeps the name of the company in the browser for the next time', async () => {
    const { user } = await open();
    const dialog = await openPdf(user);
    expect(within(dialog).queryByText('Constructora Los Andes')).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre de la constructora' }), 'Constructora Los Andes');
    expect(within(dialog).getByText('Constructora Los Andes', { selector: 'p' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gw:constructora:todos') ?? '""')).toBe('Constructora Los Andes');

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).not.toHaveClass('gw-print-open');

    const again = await openPdf(user);
    expect(within(again).getByRole('textbox', { name: 'Nombre de la constructora' })).toHaveValue('Constructora Los Andes');
  });

  it('prints from the button and closes with Escape', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { user } = await open();
    const dialog = await openPdf(user);
    expect(document.body).toHaveClass('gw-print-open');
    await user.click(within(dialog).getByRole('button', { name: 'Imprimir o guardar como PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
