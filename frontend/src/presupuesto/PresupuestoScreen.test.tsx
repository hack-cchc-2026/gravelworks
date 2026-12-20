import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_MOCK } from '../api';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, RADIER, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const view = renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('table');
  return { ...view, user: userEvent.setup() };
}

const rowOf = (name: string | RegExp) => {
  const row = screen.getAllByRole('row').find((r) => within(r).queryAllByText(name).length > 0);
  if (!row) throw new Error(`no row ${String(name)}`);
  return row;
};

/** Radier, 40,50 m²: 0,1 of a 100.000 input per m² makes 10.000 per m² and 405.000 of direct cost. */
async function buildRadierApu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Armar APU de Radier' }));
  await user.click(screen.getByRole('button', { name: 'Agregar línea de Materiales' }));
  await user.type(screen.getByRole('textbox', { name: 'Descripción de la línea de Materiales' }), 'Hormigón');
  await user.type(screen.getByRole('textbox', { name: 'Rendimiento de Hormigón' }), '0,1');
  await user.clear(screen.getByRole('textbox', { name: 'Precio unitario de Hormigón' }));
  await user.type(screen.getByRole('textbox', { name: 'Precio unitario de Hormigón' }), '100000');
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const stat = (label: string) => {
  const card = screen.getByText(label, { selector: '.gw-presupuesto__stat-label' }).closest('.gw-presupuesto__stat') as HTMLElement;
  return within(card);
};

describe('PresupuestoScreen', () => {
  it('shows the rows with their quantity, and a zero offer without prices', async () => {
    await open();
    expect(within(rowOf('Radier')).getByText('40,50')).toBeInTheDocument();
    expect(within(rowOf('Radier')).getAllByText('Sin precio')).toHaveLength(2);
    expect(stat('Total parcial').getByText('$0')).toBeInTheDocument();
    expect(within(rowOf('Cielo')).getByText('Falta fijar la escala en A-102')).toBeInTheDocument();
  });

  it('uses the manual price of the itemizado when the row has no APU, and says so', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
    await open();
    const radier = rowOf('Radier');
    expect(within(radier).getByText('$8.000')).toBeInTheDocument();
    expect(within(radier).getByText('Manual')).toBeInTheDocument();
    expect(within(radier).getByText('$324.000')).toBeInTheDocument();
    expect(within(radier).getByText('100,0 %')).toBeInTheDocument();
  });

  it('builds an APU line by line: its total becomes the price of the row and of the itemizado', async () => {
    const { user } = await open();
    await buildRadierApu(user);

    const editor = screen.getByRole('region', { name: 'APU de Radier' });
    expect(within(editor).getByText('$10.000 por m²')).toBeInTheDocument();
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(10000);

    const radier = rowOf('Radier');
    expect(within(radier).getByText('APU')).toBeInTheDocument();
    expect(within(radier).getByText('$405.000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar APU de Radier' })).toBeInTheDocument();
  });

  it('works out the offer from the direct cost with the default percentages', async () => {
    const { user } = await open();
    await buildRadierApu(user);

    // 405.000 + GG 60.750 + utilidades 46.575 = neto 512.325; IVA 97.342; total 609.667.
    expect(stat('Costo directo').getByText('$405.000')).toBeInTheDocument();
    expect(stat('Neto').getByText('$512.325')).toBeInTheDocument();
    expect(stat('Total parcial').getByText('$609.667')).toBeInTheDocument();
    const foot = screen.getAllByRole('row').filter((row) => row.closest('tfoot'));
    const amountOf = (label: string) => within(foot.find((row) => within(row).queryByText(label, { exact: false }))!).getAllByRole('cell').at(-2)?.textContent;
    expect(amountOf('Gastos generales')).toBe('$60.750');
    expect(amountOf('Utilidades')).toBe('$46.575');
    expect(amountOf('Imprevistos')).toBe('$0');
  });

  it('recalculates when a percentage changes and refuses an invalid one', async () => {
    const { user } = await open();
    await buildRadierApu(user);
    const gg = screen.getByRole('textbox', { name: 'Porcentaje de gastos generales' });
    expect(gg).toHaveValue('15');

    await user.clear(gg);
    await user.type(gg, '0');
    // 405.000 + utilidades 40.500 = neto 445.500; IVA 84.645; total 530.145.
    expect(stat('Total parcial').getByText('$530.145')).toBeInTheDocument();

    await user.clear(gg);
    await user.type(gg, 'abc');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un número entre 0 y 100.');
    expect(stat('Total parcial').getByText('$530.145')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:presupuesto:${PROJECT_ID}`) ?? '{}')).toMatchObject({ gg: 0 });
  });

  it('asks before deleting a line and clears the price with the last one', async () => {
    const { user } = await open();
    await buildRadierApu(user);

    await user.click(screen.getByRole('button', { name: 'Borrar Hormigón' }));
    const question = screen.getByRole('alertdialog', { name: 'Borrar línea' });
    expect(question).toHaveTextContent('¿Borrar «Hormigón»?');
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Rendimiento de Hormigón' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Borrar Hormigón' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar línea' }));
    expect(screen.queryByRole('textbox', { name: 'Rendimiento de Hormigón' })).not.toBeInTheDocument();
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBeUndefined();
    expect(within(rowOf('Radier')).getAllByText('Sin precio')).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem(`gw:apu:${PROJECT_ID}`) ?? '{}')).toEqual({ apus: {} });
  });

  it('duplicates the APU to another row with the same unit', async () => {
    const { user } = await open();
    await buildRadierApu(user);

    const target = screen.getByRole('combobox', { name: 'Copiar a la fila' });
    const options = within(target).getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Elige una fila', 'Muro perimetral · Superficie (una cara)', 'Cielo']);
    expect(screen.getByRole('button', { name: 'Duplicar APU' })).toBeDisabled();

    await user.selectOptions(target, 'Cielo');
    await user.click(screen.getByRole('button', { name: 'Duplicar APU' }));
    expect(screen.getByRole('status')).toHaveTextContent('APU copiado a Cielo.');
    expect(screen.getByRole('button', { name: 'Editar APU de Cielo' })).toBeInTheDocument();
    expect(getPriceStore().get(PROJECT_ID).prices['c-cielo|areaNoBackouts.SM']).toBe(10000);
  });

  it('keeps APUs and percentages in the browser for the next visit', async () => {
    const { user, unmount } = await open();
    await buildRadierApu(user);
    unmount();

    renderApp(paths.presupuesto(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table');
    expect(within(rowOf('Radier')).getByText('$405.000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar APU de Radier' })).toBeInTheDocument();
  });

  it('shows the price per m² of the slab or raft and lets the person pick the area', async () => {
    const { user } = await open();
    await buildRadierApu(user);
    // Total 609.667 over 40,50 m² is 15.054 per m².
    expect(stat('Precio por m²').getByText('$15.054')).toBeInTheDocument();
    expect(stat('Precio por m²').getByRole('combobox')).toHaveDisplayValue('Radier · 40,50 m²');
  });

  it('switches to UF', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'UF' }));
    expect(stat('Total parcial').getByText('UF 0,00')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Precio unitario (UF)' })).toBeInTheDocument();
  });

  it('converts the prices and the APUs to UF with the value of the UF, so the total keeps its worth', async () => {
    const { user } = await open();
    await buildRadierApu(user);
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(10000);
    await user.click(screen.getByRole('button', { name: 'UF' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pasar los precios a UF' });
    // An empty or zero value is not accepted.
    await user.click(within(dialog).getByRole('button', { name: 'Convertir precios' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('valor de la UF');
    expect(getPriceStore().get(PROJECT_ID).currency).toBe('CLP');
    await user.type(within(dialog).getByRole('textbox', { name: 'Valor de la UF en pesos' }), '40.000');
    await user.click(within(dialog).getByRole('button', { name: 'Convertir precios' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const saved = getPriceStore().get(PROJECT_ID);
    expect(saved.currency).toBe('UF');
    expect(saved.prices[RADIER]).toBe(0.25);
    expect(JSON.parse(localStorage.getItem(`gw:apu:${PROJECT_ID}`) ?? '{}').apus[RADIER].lines[0].price).toBe(2.5);
    // $609.667 with GG, utilidades and IVA are about UF 15,2 at 40.000 per UF (each step rounds to two decimals), not UF 609.667.
    expect(stat('Total parcial').getByText('UF 15,26')).toBeInTheDocument();
  });

  it('cancelling the conversion keeps the prices and the currency', async () => {
    const { user } = await open();
    await buildRadierApu(user);
    await user.click(screen.getByRole('button', { name: 'UF' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(getPriceStore().get(PROJECT_ID)).toMatchObject({ currency: 'CLP', prices: { [RADIER]: 10000 } });
  });

  it('downloads the presupuesto and the APUs as CSV', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    expect(screen.getByRole('menuitem', { name: 'Descargar APU' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    await buildRadierApu(user);

    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((made: Blob) => {
      blobs.push(made);
      return 'blob:presupuesto';
    });
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });

    await user.click(screen.getByRole('button', { name: 'Descargar presupuesto' }));
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Descargar APU' }));
    expect(names).toEqual(['sede-vecinal-pudahuel-presupuesto.csv', 'sede-vecinal-pudahuel-apu.csv']);

    const bytes = await Promise.all(blobs.map(readBlob));
    expect(Array.from(new Uint8Array(bytes[0]).slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const [presupuesto, apu] = bytes.map((buffer) => new TextDecoder().decode(buffer));
    expect(presupuesto).toContain('1;Radier;m²;40,50;10000;405000;100,0');
    expect(presupuesto).toContain(';Total parcial;;;;609667;');
    expect(apu).toContain('1;Radier;m²;Materiales;Hormigón;;0,1;100000;10000');
  });

  it('offers the sample APUs only in the simulated app', async () => {
    const { user } = await open();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Descargar presupuesto' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    const button = screen.queryByRole('menuitem', { name: 'Cargar APU de ejemplo' });
    // The CI runs with VITE_API_MOCK=1, a local run may not: the screen follows IS_MOCK either way.
    if (IS_MOCK) expect(button).toBeInTheDocument();
    else expect(button).not.toBeInTheDocument();
  });

  it('leaves the rows without a price out of the total and says how many are missing', async () => {
    await open();
    // Muro (two rows) and Radier have no price and Cielo is pending: the total is partial, and nothing counts as zero.
    expect(stat('Total parcial').getByText(/Faltan 4 filas por incluir\./)).toBeInTheDocument();
    expect(screen.getByText(/Faltan 4 filas por incluir\. Un precio que falta no se cuenta como cero\./)).toBeInTheDocument();
    expect(within(rowOf(/Muro perimetral · Largo/)).getAllByText('Sin precio')).toHaveLength(2);
    expect(screen.queryByText('Total', { selector: 'th' })).not.toBeInTheDocument();
  });

  it('does not overwrite a price typed by hand when the screen opens, and offers Usar APU with a question', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
    localStorage.setItem(
      `gw:apu:${PROJECT_ID}`,
      JSON.stringify({ apus: { [RADIER]: { lines: [{ id: 'l1', type: 'material', description: 'Hormigón', unit: 'm³', yield: 0.1, price: 100000 }] } } }),
    );
    const { user } = await open();
    const radier = rowOf('Radier');
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(8000);
    expect(within(radier).getByText('$8.000')).toBeInTheDocument();
    expect(within(radier).getByText('Manual (distinto del APU)')).toBeInTheDocument();

    await user.click(within(radier).getByRole('button', { name: 'Usar APU de Radier' }));
    const question = screen.getByRole('alertdialog', { name: 'Usar el APU' });
    expect(question).toHaveTextContent('El precio de Radier es $8.000. ¿Cambiarlo por $10.000');
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(8000);

    await user.click(within(rowOf('Radier')).getByRole('button', { name: 'Usar APU de Radier' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cambiar precio' }));
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(10000);
    expect(within(rowOf('Radier')).getByText('APU')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Usar APU de Radier' })).not.toBeInTheDocument();
  });

  it('keeps the manual price when the APU is edited, until Usar APU', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 8000);
    const { user } = await open();
    await buildRadierApu(user);
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(8000);
    expect(within(rowOf('Radier')).getByText('Manual (distinto del APU)')).toBeInTheDocument();
  });

  it('starts an APU from a reference only when asked, shows its origin and lets the person adjust it', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Armar APU de Radier' }));
    // Nothing is applied by itself.
    expect(screen.queryByText('Referencia: edificio habitacional, ejemplo')).not.toBeInTheDocument();
    expect(within(rowOf('Radier')).getAllByText('Sin precio')).toHaveLength(2);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Partir de una referencia' }), 'Tabique de yeso-cartón (ejemplo)');
    await user.click(screen.getByRole('button', { name: 'Usar referencia' }));
    expect(screen.getAllByText('Referencia: edificio habitacional, ejemplo').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('combobox', { name: 'Partir de una referencia' })).not.toBeInTheDocument();

    const hundred = screen.getByRole('textbox', { name: 'Rendimiento de Instalación de tabique' });
    expect(hundred).toHaveValue('0,8');
    // 5.000 + 4.000 + 4.000 + 3.000 per m²; 40,50 m² make 648.000.
    expect(within(rowOf('Radier')).getByText('$16.000')).toBeInTheDocument();
    await user.clear(hundred);
    await user.type(hundred, '1');
    expect(within(rowOf('Radier')).getByText('$17.000')).toBeInTheDocument();
    expect(getPriceStore().get(PROJECT_ID).prices[RADIER]).toBe(17000);
    expect(JSON.parse(localStorage.getItem(`gw:apu:${PROJECT_ID}`) ?? '{}').apus[RADIER].origin).toBe('Referencia: edificio habitacional, ejemplo');
  });
});
