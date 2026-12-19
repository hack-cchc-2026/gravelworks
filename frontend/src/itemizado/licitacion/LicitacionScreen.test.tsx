import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_MOCK } from '../../api';
import { paths } from '../../app/paths';
import { chooseFromMenu } from '../../test/menus';
import { renderApp } from '../../test/utils';
import { setPriceStore } from '../prices';
import { PROJECT_ID, fixtureClient } from '../testData';
import { setLicitacionStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setLicitacionStore(null);
});
afterEach(() => vi.restoreAllMocks());

const PASTE = [
  '1\tOBRA GRUESA\t\t',
  '1.1\tRadier\tm2\t40,00',
  '1.2\tMuro perimetral\tml\t100',
  '1.3\tEnfierradura\tkg\t18.500',
].join('\n');

async function open() {
  const view = renderApp(paths.licitacion(PROJECT_ID), { client: fixtureClient() });
  const user = userEvent.setup();
  await screen.findByLabelText('Pega las celdas desde Excel');
  return { ...view, user };
}

async function pasteAndLoad(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByLabelText('Pega las celdas desde Excel'));
  await user.paste(PASTE);
  await user.click(screen.getByRole('button', { name: 'Ver vista previa' }));
  await user.click(await screen.findByRole('button', { name: 'Cargar itemizado' }));
  await screen.findByRole('table', { name: /licitación/i }).catch(() => screen.findByText('Costo directo'));
}

const rowOf = (name: string | RegExp) => {
  const row = screen.getAllByRole('row').find((r) => r.textContent?.match(name));
  if (!row) throw new Error(`no row ${String(name)}`);
  return row;
};

describe('LicitacionScreen', () => {
  it('pastes the cells, guesses the columns and lets the person change them', async () => {
    const { user } = await open();
    await user.click(screen.getByLabelText('Pega las celdas desde Excel'));
    await user.paste(PASTE);
    await user.click(screen.getByRole('button', { name: 'Ver vista previa' }));
    expect(await screen.findByLabelText('Columna 2')).toHaveValue('description');
    expect(screen.getByLabelText('Columna 3')).toHaveValue('unit');
    expect(screen.getByLabelText('Columna 4')).toHaveValue('quantity');
    expect(screen.getByLabelText('Columna 1')).toHaveValue('item');

    await user.selectOptions(screen.getByLabelText('Columna 3'), '');
    expect(screen.getByText('Falta elegir la descripción y la unidad.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cargar itemizado' })).toBeDisabled();
  });

  it('keeps «Descargar CSV» visible and offers «Cargar otro itemizado» from the ⋮, which can be cancelled', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    expect(screen.getByRole('button', { name: 'Descargar CSV' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cargar otro/ })).not.toBeInTheDocument();

    await chooseFromMenu(user, 'Más acciones', 'Cargar otro itemizado');
    expect(screen.getByLabelText('Pega las celdas desde Excel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(rowOf(/1\.1/)).toBeInTheDocument();
  });

  it('keeps the title, proposes links by name and unit, and flags what is left', async () => {
    const { user } = await open();
    await pasteAndLoad(user);

    expect(rowOf('OBRA GRUESA')).toBeInTheDocument();
    const radier = rowOf(/1\.1/);
    expect(within(radier).getByRole('combobox')).toHaveDisplayValue('Radier · Área (sin descontar huecos) · m²');
    expect(within(radier).getByText('Propuesto')).toBeInTheDocument();
    // 40,50 measured against 40,00 of the mandante: +0,5 (+1 %), under the 10 % limit.
    expect(within(radier).getByText(/\+0,5/)).toBeInTheDocument();
    expect(within(radier).queryByText('Diferencia alta')).not.toBeInTheDocument();

    const muro = rowOf(/1\.2/);
    expect(within(muro).getByRole('combobox')).toHaveDisplayValue('Muro perimetral · Largo · m');

    const enfierradura = rowOf(/1\.3/);
    expect(enfierradura.querySelector('.gw-badge--warning')).toHaveTextContent('Sin enlazar');
    expect(screen.getByText(/2 de 3/)).toBeInTheDocument();
  });

  it('filters the rows with no link', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    await user.click(screen.getByRole('checkbox', { name: 'Solo sin enlazar' }));
    expect(screen.getByText('Enfierradura')).toBeInTheDocument();
    expect(screen.queryByText('Radier')).not.toBeInTheDocument();
    expect(screen.queryByText('OBRA GRUESA')).not.toBeInTheDocument();
  });

  it('links by hand, with a manual quantity, and adds the price to the direct cost', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    const row = rowOf(/1\.3/);
    await user.selectOptions(within(row).getByRole('combobox'), 'Cantidad manual');
    await user.type(screen.getByRole('textbox', { name: /Cantidad manual de 1\.3/ }), '10');
    await user.type(screen.getByRole('textbox', { name: /Precio unitario de 1\.3/ }), '2000');
    expect(within(rowOf(/1\.3/)).getByText('$20.000')).toBeInTheDocument();
    expect(within(rowOf('Costo directo')).getByText('$20.000')).toBeInTheDocument();
  });

  it('shares the price of the partida with the row linked to it', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    await user.type(screen.getByRole('textbox', { name: /Precio unitario de 1\.1/ }), '1500');
    // 40,50 × 1.500 = 60.750
    expect(within(rowOf(/1\.1/)).getByText('$60.750')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:prices:${PROJECT_ID}`) ?? '{}').prices).toMatchObject({ 'c-radier|areaNoBackouts.SM': 1500 });
  });

  it('downloads the original columns plus quantity, price and subtotal', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    await user.type(screen.getByRole('textbox', { name: /Precio unitario de 1\.1/ }), '1500');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let blob: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
      blob = value as Blob;
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await act(async () => screen.getByRole('button', { name: 'Descargar CSV' }).click());
    await waitFor(() => expect(click).toHaveBeenCalled());
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob as Blob);
    });
    const lines = text.replace('\uFEFF', '').split('\r\n');
    expect(lines[0]).toBe('Ítem;Descripción;Unidad;Cantidad referencial;Cantidad medida;Precio unitario ($);Subtotal ($)');
    expect(lines[1]).toBe('1;OBRA GRUESA;;;;;');
    expect(lines[2]).toBe('1.1;Radier;m2;40,00;40,5;1500;60750');
  });

  it('keeps the licitación between visits', async () => {
    const { user, unmount } = await open();
    await pasteAndLoad(user);
    unmount();
    renderApp(paths.licitacion(PROJECT_ID), { client: fixtureClient() });
    expect(await screen.findByText('OBRA GRUESA')).toBeInTheDocument();
  });

  // The example is only offered in the simulated app (VITE_API_MOCK=1, as in CI); the check follows the build.
  it('offers the example only in the simulated app', async () => {
    await open();
    const example = screen.queryByRole('button', { name: 'Cargar ejemplo' });
    if (IS_MOCK) expect(example).toBeInTheDocument();
    else expect(example).not.toBeInTheDocument();
  });
});

describe('LicitacionScreen in the project layout', () => {
  it('keeps the Itemizado tab active and offers the way back', async () => {
    const { user, router } = await open();
    expect(screen.getByRole('link', { name: 'Itemizado' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: 'Volver al itemizado' }));
    expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID));
  });

  it('puts the actions and the note in the head of the project', async () => {
    const { user } = await open();
    await pasteAndLoad(user);
    const actions = screen.getByTestId('project-actions');
    expect(within(actions).getByRole('button', { name: 'Descargar CSV' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: /Cargar otro/ })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    // One of the three rows has no link, and the note says so.
    expect(within(screen.getByTestId('project-note')).getByText('1 fila sin enlazar')).toBeInTheDocument();
  });

  it('is reached from the itemizado', async () => {
    const view = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    const user = userEvent.setup();
    await screen.findByRole('table');
    await chooseFromMenu(user, 'Más acciones', 'Itemizado de la licitación', screen.getByTestId('project-actions'));
    expect(view.router.state.location.pathname).toBe(paths.licitacion(PROJECT_ID));
  });
});
