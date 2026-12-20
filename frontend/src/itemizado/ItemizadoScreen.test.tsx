import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { setPriceStore } from './prices';
import { setSupersededStore } from '../comparar/superseded';
import { PAGES, PROJECT_ID, TAKEOFFS, TOTALS, fixtureClient } from './testData';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setSupersededStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const view = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('table');
  return { ...view, user: userEvent.setup() };
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const rowOf = (name: string | RegExp) => {
  const row = screen.getAllByRole('row').find((r) => within(r).queryAllByText(name).length > 0 || r.textContent?.match(name));
  if (!row) throw new Error(`no row ${String(name)}`);
  return row;
};
const priceField = (label: string) => screen.getByRole('textbox', { name: label });

describe('ItemizadoScreen', () => {
  it('shows one row per quantity with kind, unit, quantity and its sheets', async () => {
    await open();
    const muroLength = rowOf(/Muro perimetral · Largo/);
    expect(within(muroLength).getByText('Lineal')).toBeInTheDocument();
    expect(within(muroLength).getByText('100,00')).toBeInTheDocument();
    expect(within(muroLength).getByRole('link', { name: /A-101/ })).toBeInTheDocument();

    const radier = rowOf(/Radier/);
    expect(within(radier).getByText('Área')).toBeInTheDocument();
    expect(within(radier).getByText('40,50')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(1 + 2 + 4 + 1); // head, two specialty heads (architecture and structure), four rows, foot
  });

  it('shows Sin precio on a measured row without price', async () => {
    await open();
    expect(within(rowOf(/Radier/)).getByText('Sin precio')).toBeInTheDocument();
  });

  it('shows the reason of a pending row and no subtotal', async () => {
    await open();
    const cielo = rowOf(/Cielo/);
    const reason = within(cielo).getByText('Falta fijar la escala en A-102');
    expect(reason).toHaveClass('gw-badge--warning');
    expect(within(cielo).queryByText('Sin precio')).not.toBeInTheDocument();
  });

  it('puts no note in the head of the project about pending or unpriced rows', async () => {
    await open();
    expect(within(rowOf(/Radier/)).getByText('Sin precio')).toBeInTheDocument();
    expect(screen.getByTestId('project-note')).toBeEmptyDOMElement();
    expect(screen.queryByText(/sin precio$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/fila pendiente/)).not.toBeInTheDocument();
  });

  it('shows each sheet as a chip with its code and revision, and the full name on hover', async () => {
    const named = { 'pg-101': 'A-101 Planta piso tipo (rev. A)', 'pg-102': 'A-102 Planta cubierta' } as Record<string, string>;
    const client = fixtureClient({ listPages: async () => structuredClone(PAGES).map((page) => ({ ...page, name: named[page.id] ?? page.name })) });
    renderApp(paths.itemizado(PROJECT_ID), { client });
    await screen.findByRole('table');

    const chip = await waitFor(() => within(rowOf(/Radier/)).getByRole('link', { name: 'Abrir A-101 Planta piso tipo (rev. A) con la partida Radier' }));
    expect(chip).toHaveTextContent(/^A-101 · A$/);
    expect(chip).toHaveAttribute('title', 'A-101 Planta piso tipo (rev. A)');
    expect(chip).toHaveClass('gw-chip');
    expect(chip).toHaveAttribute('href', `/projects/${PROJECT_ID}/pages/pg-101?partida=c-radier`);
  });

  it('multiplies quantity by price and adds the subtotals into the direct cost', async () => {
    const { user } = await open();
    await user.type(priceField('Precio unitario de Muro perimetral, Largo'), '1500');
    await user.type(priceField('Precio unitario de Muro perimetral, Superficie (una cara)'), '20000');

    expect(within(rowOf(/Muro perimetral · Largo/)).getByText('$150.000')).toBeInTheDocument();
    expect(within(rowOf(/Muro perimetral · Superficie/)).getByText('$5.000.000')).toBeInTheDocument();
    expect(within(screen.getAllByRole('row').at(-1) as HTMLElement).getByText('$5.150.000')).toBeInTheDocument();
  });

  it('leaves a pending row out of the direct cost even with a price', async () => {
    const { user } = await open();
    await user.type(priceField('Precio unitario de Cielo'), '9999');
    expect(within(rowOf(/Cielo/)).queryByText(/\$/)).not.toBeInTheDocument();
    expect(within(screen.getAllByRole('row').at(-1) as HTMLElement).getByText('$0')).toBeInTheDocument();
  });

  it('keeps the prices in localStorage of the project and brings them back after a reload', async () => {
    const { user, unmount } = await open();
    await user.type(priceField('Precio unitario de Radier'), '2500');
    expect(JSON.parse(localStorage.getItem(`gw:prices:${PROJECT_ID}`) ?? '{}').prices).toEqual({ 'c-radier|areaNoBackouts.SM': 2500 });
    unmount();

    await open();
    expect(priceField('Precio unitario de Radier')).toHaveValue('2.500');
    expect(within(rowOf(/Radier/)).getByText('$101.250')).toBeInTheDocument();
  });

  it('removes the price when the field is emptied', async () => {
    const { user } = await open();
    const field = priceField('Precio unitario de Radier');
    await user.type(field, '10');
    await user.clear(field);
    expect(within(rowOf(/Radier/)).getByText('Sin precio')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:prices:${PROJECT_ID}`) ?? '{}').prices).toEqual({});
  });

  it('shows the error under the field and saves nothing when the price is not valid', async () => {
    const { user } = await open();
    const field = priceField('Precio unitario de Radier');
    await user.type(field, '-5');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveClass('gw-input--error');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un número igual o mayor que 0.');
    expect(field).toHaveAccessibleDescription('Escribe un número igual o mayor que 0.');
    expect(within(rowOf(/Radier/)).getByText('Sin precio')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, '30');
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(rowOf(/Radier/)).getByText('$1.215')).toBeInTheDocument();
  });

  it('starts in pesos and switches to UF with two decimals and a decimal comma', async () => {
    const { user } = await open();
    const pesos = screen.getByRole('button', { name: '$' });
    const uf = screen.getByRole('button', { name: 'UF' });
    expect(pesos).toHaveAttribute('aria-pressed', 'true');
    expect(uf).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('columnheader', { name: 'Precio unitario ($)' })).toBeInTheDocument();

    // Without prices yet there is nothing to convert: the switch is immediate.
    await user.click(uf);
    expect(uf).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.type(priceField('Precio unitario de Radier'), '0,5');
    expect(screen.getByRole('columnheader', { name: 'Subtotal (UF)' })).toBeInTheDocument();
    expect(within(rowOf(/Radier/)).getByText('UF 20,25')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:prices:${PROJECT_ID}`) ?? '{}').currency).toBe('UF');
  });

  it('links every measured sheet to its editor with the condition as evidence', async () => {
    await open();
    const link = within(rowOf(/Radier/)).getByRole('link', { name: /A-101/ });
    expect(link).toHaveAttribute('href', `/projects/${PROJECT_ID}/pages/pg-101?partida=c-radier`);
  });

  it('downloads the CSV with the BOM, ; and the direct cost, named after the project', async () => {
    const { user } = await open();
    await user.type(priceField('Precio unitario de Muro perimetral, Largo'), '1500');

    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((made: Blob) => {
      blob = made;
      return 'blob:itemizado';
    });
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });

    await user.click(screen.getByRole('button', { name: 'Descargar' }));
    expect(fileName).toBe('sede-vecinal-pudahuel-itemizado.csv');
    expect(blob?.type).toContain('text/csv');

    const bytes = new Uint8Array(await readBlob(blob as Blob));
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Partida;Medida;Tipo;Unidad;Cantidad;Hojas;Precio unitario ($);Subtotal ($);Estado');
    expect(text).toContain('Muro perimetral;Largo;Lineal;m;100;A-101;1500;150000;');
    expect(text).toContain('Costo directo;;;;;;;150000;');
    expect(text).toContain('Pendiente: Falta fijar la escala en A-102');
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:itemizado'));
  });

  it('says so when the project has no conditions', async () => {
    const client = fixtureClient({ listConditions: async () => [], listQuantities: async () => [] });
    renderApp(paths.itemizado(PROJECT_ID), { client });
    expect(await screen.findByText('Todavía no hay partidas.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeDisabled();
  });

  it('asks again when the measurement changes elsewhere: the quantity is read from the API each time the screen opens', async () => {
    let radier = 40.5;
    const client = fixtureClient({
      listQuantities: async () => {
        return [
        { condition_id: 'c-radier', name: 'Radier', kind: 'area', qkey: 'areaNoBackouts.SM', total: radier, measured_pages: 1, unmeasured_pages: 0, warnings: [] },
      ];
      },
      listConditions: async () => [(await fixtureClient().listConditions(PROJECT_ID))[1]],
    });
    const first = renderApp(paths.itemizado(PROJECT_ID), { client });
    await screen.findByText('40,50');

    radier = 55;
    await act(() => first.router.navigate(paths.project(PROJECT_ID)));
    await screen.findByRole('heading', { name: 'Sede vecinal Pudahuel' });
    await act(() => first.router.navigate(paths.itemizado(PROJECT_ID)));
    expect(await screen.findByText('55,00')).toBeInTheDocument();
  });
  describe('with a sheet replaced by a newer revision', () => {
    // A-101 rev. B repeats the walls with 120 m; the backend, as always, adds both sheets (100 + 120).
    const revB = { ...PAGES[0], id: 'pg-103', page_number: 3, name: 'A-101 rev. B' };
    const revBTakeoff = {
      page: revB,
      shapes: [{ ...TAKEOFFS['pg-101'].shapes[0], id: 's9', page_id: 'pg-103' }],
      measurements: [
        { condition_id: 'c-muro', qkey: 'lineLength.LM', value: 120, reason: null, warnings: [] },
        { condition_id: 'c-muro', qkey: 'surfaceAreaSingleSide.SM', value: 300, reason: null, warnings: [] },
      ],
    };
    const twoRevisions = () =>
      fixtureClient({
        listPages: async () => structuredClone([...PAGES, revB]),
        getTakeoff: async (pageId) => structuredClone(pageId === 'pg-103' ? revBTakeoff : TAKEOFFS[pageId]),
        listQuantities: async () =>
          structuredClone(TOTALS).map((total) =>
            total.condition_id === 'c-muro' ? { ...total, total: (total.total ?? 0) + (total.qkey === 'lineLength.LM' ? 120 : 300), measured_pages: 2 } : total,
          ),
      });

    it('adds both revisions while none is replaced', async () => {
      renderApp(paths.itemizado(PROJECT_ID), { client: twoRevisions() });
      await screen.findByRole('table');
      expect(within(rowOf(/Muro perimetral · Largo/)).getByText('220,00')).toBeInTheDocument();
    });

    it('leaves the replaced sheet out of the quantity, the sheets of the row and the cost', async () => {
      localStorage.setItem(`gw:versiones:${PROJECT_ID}`, JSON.stringify({ superseded: ['pg-101'] }));
      renderApp(paths.itemizado(PROJECT_ID), { client: twoRevisions() });
      await screen.findByRole('table');
      await waitFor(() => expect(within(rowOf(/Muro perimetral · Largo/)).getByText('120,00')).toBeInTheDocument());

      const muro = rowOf(/Muro perimetral · Largo/);
      expect(within(muro).getByRole('link', { name: /A-101 rev\. B/ })).toBeInTheDocument();
      expect(within(muro).queryByRole('link', { name: /Abrir A-101 con/ })).not.toBeInTheDocument();
      expect(within(rowOf(/Muro perimetral · Superficie/)).getByText('300,00')).toBeInTheDocument();
      // The raft was measured only on the replaced sheet: it is no longer part of the itemizado quantities.
      expect(within(rowOf(/Radier/)).getByText('0,00')).toBeInTheDocument();
    });
  });
});
