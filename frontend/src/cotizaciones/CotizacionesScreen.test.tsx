import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_MOCK } from '../api';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { chooseFromMenu, openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { setMaterialesStore } from '../materiales/store';
import { exampleState } from './example';
import type { CotizacionesState, QuoteRequest } from './model';
import { createLocalStorageCotizacionesStore, setCotizacionesStore, type CotizacionesStore } from './store';
import { invitee, item, sampleRequest } from './testData';

// The tests choose their own store, with or without the example, so they give the same result whether or not the
// app runs against the simulated API (`VITE_API_MOCK=1`, as the CI does).
let store: CotizacionesStore;

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setMaterialesStore(null);
  store = createLocalStorageCotizacionesStore(localStorage);
  setCotizacionesStore(store);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  setCotizacionesStore(null);
  setPriceStore(null);
  setMaterialesStore(null);
});

const saved = (): QuoteRequest[] => store.get(PROJECT_ID).requests;

function seed(...requests: QuoteRequest[]) {
  store.update(PROJECT_ID, () => ({ requests }));
}

async function open(section?: string) {
  const user = userEvent.setup();
  const view = renderApp(paths.cotizaciones(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' });
  if (section) await user.click(await screen.findByRole('button', { name: section }));
  return { ...view, user };
}

const sectionNav = () => screen.findByRole('group', { name: 'Secciones de la solicitud' });
const goTo = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(within(await sectionNav()).getByRole('button', { name }));

describe('CotizacionesScreen', () => {
  it('is a tab of the project, after Materiales, and has no head of its own', async () => {
    await open();
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).getByRole('link', { name: 'Cotizaciones' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Gestión', 'Entregables', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Nueva solicitud' })).toBeInTheDocument();
  });

  it('keeps a long request name in two lines at most, with the whole name in the tooltip', async () => {
    const name = 'Cotización de instalaciones sanitarias, eléctricas y de climatización para el módulo A de la sede vecinal con entrega en obra';
    seed(sampleRequest({ name }));
    await open();
    const title = within(screen.getByRole('list', { name: 'Solicitudes' })).getByText(name);
    expect(title).toHaveAttribute('title', name);
    expect(title).toHaveClass('gw-clamp--2');
  });

  it('starts with an empty state that asks for the first request', async () => {
    await open();
    expect(screen.getByRole('heading', { name: 'Todavía no pides cotizaciones' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Solicitudes' })).not.toBeInTheDocument();
    expect(screen.getByTestId('project-note')).toBeEmptyDOMElement();
  });

  describe('new request', () => {
    async function fillName(user: ReturnType<typeof userEvent.setup>, name: string) {
      await user.type(screen.getByRole('textbox', { name: 'Nombre' }), name);
    }

    it('proposes the dates counting back from the close, and every date can be edited', async () => {
      const { user } = await open();
      await user.click(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Nueva solicitud' }));
      await fillName(user, 'Pisos del módulo A');
      fireEvent.change(screen.getByLabelText('Cierre de la licitación'), { target: { value: '2027-01-17' } });

      // Today is 2026-12-18: confirmation in 5 days, quotes 15 days before the close, the rest to review.
      expect(screen.getByLabelText('Confirmación de participación')).toHaveValue('2026-12-23');
      expect(screen.getByLabelText('Fecha límite de respuesta')).toHaveValue('2027-01-02');
      expect(screen.getByText(/Revisión de las cotizaciones: 15 días/)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Fecha límite de respuesta'), { target: { value: '2027-01-05' } });
      expect(screen.getByLabelText('Fecha límite de respuesta')).toHaveValue('2027-01-05');
      expect(screen.getByText(/Revisión de las cotizaciones: 12 días/)).toBeInTheDocument();

      // Once edited, a new close does not overwrite the date; «Proponer fechas» brings the proposal back.
      fireEvent.change(screen.getByLabelText('Cierre de la licitación'), { target: { value: '2027-01-20' } });
      expect(screen.getByLabelText('Fecha límite de respuesta')).toHaveValue('2027-01-05');
      await user.click(screen.getByRole('button', { name: 'Proponer fechas' }));
      expect(screen.getByLabelText('Fecha límite de respuesta')).toHaveValue('2027-01-05');

      await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
      expect(saved()).toHaveLength(1);
      expect(saved()[0]).toMatchObject({ name: 'Pisos del módulo A', kind: 'materiales', closingDate: '2027-01-20', confirmBy: '2026-12-23', responseDeadline: '2027-01-05' });
      // It opens on the items, to fill them next.
      expect(await screen.findByRole('button', { name: 'Agregar ítem' })).toBeInTheDocument();
    });

    it('asks for what is missing and rejects dates out of order', async () => {
      const { user } = await open();
      await user.click(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Nueva solicitud' }));
      await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
      expect(screen.getByText('Falta el nombre.')).toBeInTheDocument();
      expect(screen.getByText('Falta la fecha de cierre.')).toBeInTheDocument();
      expect(saved()).toHaveLength(0);

      fireEvent.change(screen.getByLabelText('Cierre de la licitación'), { target: { value: '2027-01-17' } });
      fireEvent.change(screen.getByLabelText('Fecha límite de respuesta'), { target: { value: '2027-02-01' } });
      expect(screen.getByText('La fecha límite no puede ser posterior al cierre.')).toBeInTheDocument();
    });

    it('creates a request of specialties', async () => {
      const { user } = await open();
      await user.click(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Nueva solicitud' }));
      await fillName(user, 'Instalaciones eléctricas');
      await user.selectOptions(screen.getByLabelText('Tipo'), 'especialidad');
      fireEvent.change(screen.getByLabelText('Cierre de la licitación'), { target: { value: '2027-02-10' } });
      await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
      expect(saved()[0].kind).toBe('especialidad');
      await user.click(await screen.findByRole('button', { name: 'Invitados' }));
      expect(screen.getByText(/Agrega los contratistas/)).toBeInTheDocument();
    });
  });

  describe('board', () => {
    it('shows items with price over the total, what is missing, who did not answer and the days left', async () => {
      seed(sampleRequest());
      await open();
      expect(within(screen.getByTestId('project-note')).getByText('3 de 4 con precio')).toBeInTheDocument();
      const summary = screen.getByRole('region', { name: 'Resumen' });
      expect(within(summary).getByText('3 de 4 con precio')).toBeInTheDocument();
      expect(within(summary).getByText('Quedan 5 días')).toBeInTheDocument();

      const missing = screen.getByRole('list', { name: 'Ítems sin precio' });
      expect(within(missing).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Cruceta · Falta especificar']);
      const unanswered = screen.getByRole('list', { name: 'Sin respuesta' });
      expect(within(unanswered).getByText('Proveedor C')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('warns when 3 days or fewer are left and items are missing', async () => {
      seed(sampleRequest({ responseDeadline: '2026-12-20' }));
      await open();
      expect(screen.getByRole('alert')).toHaveTextContent('Quedan 2 días para el plazo de respuesta y faltan 1 ítem sin precio.');
    });

    it('does not warn about time when nothing is missing', async () => {
      seed(sampleRequest({ responseDeadline: '2026-12-19', items: [item('a', 'Cerámica')] }));
      await open();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('Todos los ítems tienen precio de al menos un invitado.')).toBeInTheDocument();
    });

    it('warns when nobody can quote', async () => {
      seed(sampleRequest({ invitees: [invitee('1', 'Uno', 'declino'), invitee('2', 'Dos', 'sin-respuesta')] }));
      await open();
      expect(screen.getByRole('alert')).toHaveTextContent('Nadie puede cotizar: todos los proveedores declinaron o no respondieron.');
    });

    it('says when the deadline already passed', async () => {
      seed(sampleRequest({ responseDeadline: '2026-12-15' }));
      await open();
      expect(screen.getByRole('alert')).toHaveTextContent('El plazo de respuesta ya venció y faltan 1 ítem sin precio.');
      expect(within(screen.getByRole('region', { name: 'Resumen' })).getByText('Venció hace 3 días')).toBeInTheDocument();
    });
  });

  describe('comparison', () => {
    it('has items as rows and invitees as columns, marks the lowest price and writes «Sin precio», never 0', async () => {
      seed(sampleRequest());
      const { user } = await open();
      await goTo(user, 'Comparativo');
      const table = screen.getByRole('table');
      expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
        'Ítem',
        'Cantidad',
        'Proveedor A3 de 4 con precio',
        'Proveedor B2 de 4 con precio',
        'Proveedor C0 de 4 con precio',
      ]);

      const rowOf = (name: string) => within(table).getByRole('row', { name: new RegExp(`^${name}`) });
      // Cerámica: only A priced it. Adhesivo: B is lower. Fragüe: A is lower.
      expect(within(rowOf('Cerámica')).getByText('Menor')).toBeInTheDocument();
      const adhesive = within(rowOf('Adhesivo')).getAllByRole('cell');
      expect(adhesive[1]).toHaveTextContent('$60');
      expect(adhesive[1]).not.toHaveTextContent('Menor');
      expect(adhesive[2]).toHaveTextContent('$50Menor');
      expect(within(rowOf('Fragüe')).getAllByRole('cell')[1]).toHaveTextContent('$30Menor');
      expect(within(rowOf('Fragüe')).getAllByRole('cell')[2]).not.toHaveTextContent('Menor');

      // A cell without price says so, and no cell of the table shows a zero price.
      expect(within(rowOf('Cruceta')).getAllByText('Sin precio')).toHaveLength(3);
      expect(within(rowOf('Cerámica')).getAllByText('Sin precio')).toHaveLength(2);
      expect(within(table).queryByText(/^\$0$/)).not.toBeInTheDocument();
      expect(within(table).queryByText('0')).not.toBeInTheDocument();
    });

    it('leaves out an invitee that declined and says so', async () => {
      seed(sampleRequest({ invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 100 }), invitee('D', 'Proveedor D', 'declino')] }));
      const { user } = await open();
      await goTo(user, 'Comparativo');
      expect(screen.queryByRole('columnheader', { name: /Proveedor D/ })).not.toBeInTheDocument();
      expect(screen.getByText('Declinaron: Proveedor D.')).toBeInTheDocument();
    });

    it('offers «Usar este precio» only on items linked to a partida', async () => {
      const linked = item('a', 'Cerámica', { link: { conditionId: 'c-radier', qkey: 'areaNoBackouts.SM', partida: 'Radier', kind: 'Área' } });
      seed(sampleRequest({ items: [linked, item('b', 'Adhesivo')], invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 100, b: 60 })] }));
      const { user } = await open();
      await goTo(user, 'Comparativo');
      expect(screen.getAllByRole('button', { name: /^Usar este precio/ })).toHaveLength(1);
    });
  });

  describe('use a price in the itemizado', () => {
    const KEY = { conditionId: 'c-radier', qkey: 'areaNoBackouts.SM' };
    const linked = () => item('a', 'Cerámica', { link: { ...KEY, partida: 'Radier', kind: 'Área' } });

    async function openComparison() {
      seed(sampleRequest({ items: [linked()], invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 1500 }), invitee('B', 'Proveedor B', 'cotizo', { a: 1800 })] }));
      getPriceStore().set(PROJECT_ID, KEY.conditionId, KEY.qkey, 1000);
      const view = await open();
      await goTo(view.user, 'Comparativo');
      return view;
    }

    const priceInItemizado = () => getPriceStore().get(PROJECT_ID).prices[`${KEY.conditionId}|${KEY.qkey}`];

    it('asks first, in place, and writes nothing until it is confirmed', async () => {
      const { user } = await openComparison();
      await user.click(screen.getByRole('button', { name: 'Usar este precio: Cerámica, Proveedor A' }));

      const dialog = screen.getByRole('alertdialog', { name: 'Usar precio: Cerámica, Proveedor A' });
      expect(dialog).toHaveTextContent('$1.500');
      expect(dialog).toHaveTextContent('Reemplaza $1.000 en el itemizado');
      expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
      expect(priceInItemizado()).toBe(1000);

      await user.click(within(dialog).getByRole('button', { name: 'Usar precio' }));
      expect(priceInItemizado()).toBe(1500);
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Precio escrito en el itemizado: Radier, $1.500 (Proveedor A).');
    });

    it('does not change the itemizado when it is cancelled, with the button or with Esc', async () => {
      const { user } = await openComparison();
      await user.click(screen.getByRole('button', { name: 'Usar este precio: Cerámica, Proveedor B' }));
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Usar este precio: Cerámica, Proveedor B' })).toHaveFocus();

      await user.click(screen.getByRole('button', { name: 'Usar este precio: Cerámica, Proveedor B' }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(priceInItemizado()).toBe(1000);
    });

    it('never applies by itself when the prices change', async () => {
      seed(sampleRequest({ items: [linked()], invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 1500 })] }));
      const { user } = await open();
      expect(priceInItemizado()).toBeUndefined();
      await goTo(user, 'Comparativo');
      expect(priceInItemizado()).toBeUndefined();
    });
  });

  describe('items', () => {
    it('adds an item by hand, with «Falta especificar» when the specification is not known', async () => {
      seed(sampleRequest({ items: [], invitees: [] }));
      const { user } = await open('Ítems');
      await user.click(screen.getByRole('button', { name: 'Agregar ítem' }));
      const form = screen.getByRole('form', { name: 'Nuevo ítem' });
      await user.type(within(form).getByLabelText('Descripción'), 'Pintura látex');
      await user.type(within(form).getByLabelText('Unidad'), 'tineta');
      await user.type(within(form).getByLabelText('Cantidad'), '12');
      await user.click(within(form).getByRole('button', { name: 'Agregar ítem' }));

      const row = within(screen.getByRole('table')).getByRole('row', { name: /Pintura látex/ });
      expect(within(row).getByText('Falta especificar')).toBeInTheDocument();
      expect(saved()[0].items[0]).toMatchObject({ description: 'Pintura látex', spec: '', unit: 'tineta', quantity: 12, link: null });
    });

    it('asks for the description and the unit, and does not take a zero quantity', async () => {
      seed(sampleRequest({ items: [], invitees: [] }));
      const { user } = await open('Ítems');
      await user.click(screen.getByRole('button', { name: 'Agregar ítem' }));
      const form = screen.getByRole('form', { name: 'Nuevo ítem' });
      await user.type(within(form).getByLabelText('Cantidad'), '0');
      expect(within(form).getByText('Escribe una cantidad mayor que 0, o déjala vacía.')).toBeInTheDocument();
      await user.click(within(form).getByRole('button', { name: 'Agregar ítem' }));
      expect(within(form).getByText('Falta la descripción.')).toBeInTheDocument();
      expect(within(form).getByText('Falta la unidad.')).toBeInTheDocument();
      expect(saved()[0].items).toHaveLength(0);
    });

    it('adds items from the quantities of the project, with their partida, type and unit', async () => {
      seed(sampleRequest({ items: [], invitees: [] }));
      const { user } = await open('Ítems');
      await user.click(screen.getByRole('button', { name: 'Agregar desde cantidades' }));
      const list = await screen.findByRole('list', { name: 'Cantidades disponibles' });
      expect(within(list).getAllByRole('checkbox')).toHaveLength(4);
      expect(within(list).getByText(/Cielo/)).toHaveTextContent('Sin medir');

      await user.click(within(list).getByRole('checkbox', { name: /Radier/ }));
      await user.click(screen.getByRole('button', { name: 'Agregar seleccionados' }));

      const [added] = saved()[0].items;
      expect(added).toMatchObject({ description: 'Radier', unit: 'm²', quantity: 40.5, spec: '', link: { conditionId: 'c-radier', qkey: 'areaNoBackouts.SM', partida: 'Radier', kind: 'Área' } });
      const row = within(screen.getByRole('table')).getByRole('row', { name: /Radier/ });
      expect(within(row).getByText('Falta especificar')).toBeInTheDocument();
      expect(within(row).getByText(/Área/)).toBeInTheDocument();

      // What is already in the request is not offered twice.
      await user.click(screen.getByRole('button', { name: 'Agregar desde cantidades' }));
      const again = await screen.findByRole('list', { name: 'Cantidades disponibles' });
      expect(within(again).getByRole('checkbox', { name: /Radier/ })).toBeDisabled();
    });

    it('asks before removing an item, and says it also removes its prices', async () => {
      seed(sampleRequest());
      const { user } = await open('Ítems');
      await chooseFromMenu(user, 'Más acciones de Adhesivo', 'Quitar');
      const dialog = screen.getByRole('alertdialog', { name: 'Quitar Adhesivo' });
      expect(dialog).toHaveTextContent('También se borran los precios');
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(saved()[0].items).toHaveLength(4);
      expect(screen.getByRole('button', { name: 'Más acciones de Adhesivo' })).toHaveFocus();

      await chooseFromMenu(user, 'Más acciones de Adhesivo', 'Quitar');
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar ítem' }));
      expect(saved()[0].items.map((each) => each.id)).toEqual(['a', 'c', 'd']);
      expect('b' in saved()[0].invitees[0].prices).toBe(false);
    });

    it('has the row actions in the ⋮ menu, with the removal in red', async () => {
      seed(sampleRequest());
      const { user } = await open('Ítems');
      const menu = await openMenu(user, 'Más acciones de Cruceta');
      expect(within(menu).getAllByRole('menuitem').map((each) => each.textContent)).toEqual(['Editar', 'Quitar']);
      expect(within(menu).getByRole('menuitem', { name: 'Quitar' })).toHaveClass('gw-menu__item--danger');
      expect(screen.queryByRole('button', { name: 'Quitar Cruceta' })).not.toBeInTheDocument();
    });

    it('adds items from the materials list of the project, with their specification and unit', async () => {
      localStorage.setItem(
        `gw:materiales:${PROJECT_ID}`,
        JSON.stringify({
          items: [
            { id: 'm1', conditionId: 'c-radier', qkey: 'areaNoBackouts.SM', name: 'Cerámica', kind: 'terminacion', grade: '', brand: 'Marca', model: 'Tipo 1', color: 'Gris', unit: 'm²', rate: 1.05 },
            { id: 'm2', conditionId: 'c-radier', qkey: 'areaNoBackouts.SM', name: 'Adhesivo', kind: 'estructural', grade: '', brand: '', model: '', color: '', unit: 'saco', rate: 0.2 },
          ],
          losses: {},
          elements: {},
        }),
      );
      setMaterialesStore(null);
      seed(sampleRequest({ items: [], invitees: [] }));
      const { user } = await open('Ítems');
      await user.click(screen.getByRole('button', { name: 'Agregar desde materiales' }));
      const list = await screen.findByRole('list', { name: 'Materiales disponibles' });
      expect(within(list).getAllByRole('checkbox')).toHaveLength(2);
      await user.click(within(list).getByRole('checkbox', { name: /Cerámica/ }));
      await user.click(within(list).getByRole('checkbox', { name: /Adhesivo/ }));
      await user.click(screen.getByRole('button', { name: 'Agregar seleccionados' }));

      const added = saved()[0].items;
      expect(added.find((each) => each.description === 'Cerámica')).toMatchObject({ spec: 'Marca · Tipo 1 · Gris', unit: 'm²', link: null });
      expect(added.find((each) => each.description === 'Cerámica')?.quantity).toBeCloseTo(42.525);
      // Without the attribute it needs, the specification stays unknown.
      expect(added.find((each) => each.description === 'Adhesivo')).toMatchObject({ spec: '', unit: 'saco' });
      expect(within(screen.getByRole('table')).getByRole('row', { name: /Adhesivo/ })).toHaveTextContent('Falta especificar');
    });

    it('offers the materials list only in a request of materials', async () => {
      seed(sampleRequest({ kind: 'especialidad' }));
      await open('Ítems');
      expect(screen.queryByRole('button', { name: 'Agregar desde materiales' })).not.toBeInTheDocument();
    });

    it('edits an item', async () => {
      seed(sampleRequest());
      const { user } = await open('Ítems');
      await chooseFromMenu(user, 'Más acciones de Cruceta', 'Editar');
      const form = screen.getByRole('form', { name: 'Editar Cruceta' });
      await user.type(within(form).getByLabelText('Especificación'), 'Plástica 2 mm');
      await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));
      expect(saved()[0].items[3].spec).toBe('Plástica 2 mm');
      expect(screen.getByText('Plástica 2 mm')).toBeInTheDocument();
    });
  });

  describe('invitees', () => {
    it('adds an invitee as «Invitado» and changes its state', async () => {
      seed(sampleRequest({ invitees: [] }));
      const { user } = await open('Invitados');
      await user.click(screen.getByRole('button', { name: 'Agregar invitado' }));
      const form = screen.getByRole('form', { name: 'Nuevo invitado' });
      await user.type(within(form).getByLabelText('Nombre'), 'Proveedor Nuevo');
      await user.type(within(form).getByLabelText('Contacto'), 'ventas@nuevo.example');
      await user.click(within(form).getByRole('button', { name: 'Agregar invitado' }));

      expect(saved()[0].invitees[0]).toMatchObject({ name: 'Proveedor Nuevo', contact: 'ventas@nuevo.example', status: 'invitado' });
      const select = screen.getByRole('combobox', { name: 'Estado de Proveedor Nuevo' });
      expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Invitado', 'Confirmó', 'Declinó', 'Cotizó', 'Sin respuesta']);
      await user.selectOptions(select, 'declino');
      expect(saved()[0].invitees[0].status).toBe('declino');
    });

    it('asks before removing an invitee', async () => {
      seed(sampleRequest());
      const { user } = await open('Invitados');
      await chooseFromMenu(user, 'Más acciones de Proveedor C', 'Quitar');
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
      expect(saved()[0].invitees).toHaveLength(3);
      await chooseFromMenu(user, 'Más acciones de Proveedor C', 'Quitar');
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar invitado' }));
      expect(saved()[0].invitees.map((each) => each.id)).toEqual(['A', 'B']);
    });
  });

  describe('prices received', () => {
    it('writes a price per item, moves the invitee to «Cotizó» and records the day received', async () => {
      seed(sampleRequest());
      const { user } = await open('Precios');
      await user.selectOptions(screen.getByLabelText('Invitado'), 'C');
      await user.type(screen.getByLabelText('Precio unitario de Proveedor C para Cruceta'), '1500');

      const received = saved()[0].invitees[2];
      expect(received).toMatchObject({ prices: { d: 1500 }, status: 'cotizo', receivedAt: '2026-12-18' });
      expect(screen.getByLabelText('Fecha de recepción')).toHaveValue('2026-12-18');
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent('1 de 4 ítems con precio');

      fireEvent.change(screen.getByLabelText('Fecha de recepción'), { target: { value: '2026-12-17' } });
      expect(saved()[0].invitees[2].receivedAt).toBe('2026-12-17');
    });

    it('clears a price when the field is emptied: it goes back to no price, not to zero', async () => {
      seed(sampleRequest());
      const { user } = await open('Precios');
      await user.clear(screen.getByLabelText('Precio unitario de Proveedor A para Cerámica'));
      expect('a' in saved()[0].invitees[0].prices).toBe(false);
    });

    it('does not save zero or text, and says why', async () => {
      seed(sampleRequest());
      const { user } = await open('Precios');
      await user.selectOptions(screen.getByLabelText('Invitado'), 'C');
      const input = screen.getByLabelText('Precio unitario de Proveedor C para Cruceta');
      await user.type(input, '0');
      expect(screen.getByRole('alert')).toHaveTextContent('Escribe un precio mayor que 0.');
      await user.clear(input);
      await user.type(input, 'abc');
      expect(screen.getByRole('alert')).toHaveTextContent('Escribe un precio mayor que 0.');
      expect(saved()[0].invitees[2].prices).toEqual({});
      expect(saved()[0].invitees[2].status).toBe('sin-respuesta');
    });

    it('does not carry an invalid draft over to another invitee', async () => {
      seed(sampleRequest());
      const { user } = await open('Precios');
      await user.selectOptions(screen.getByLabelText('Invitado'), 'C');
      await user.type(screen.getByLabelText('Precio unitario de Proveedor C para Cruceta'), 'abc');
      expect(screen.getByRole('alert')).toBeInTheDocument();
      await user.selectOptions(screen.getByLabelText('Invitado'), 'B');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Precio unitario de Proveedor B para Cruceta')).toHaveValue('');
    });

    it('takes no price from an invitee that declined', async () => {
      seed(sampleRequest({ invitees: [invitee('D', 'Proveedor D', 'declino')] }));
      await open('Precios');
      expect(screen.getByLabelText('Precio unitario de Proveedor D para Cruceta')).toBeDisabled();
      expect(screen.getByText('Declinó: no cotiza.')).toBeInTheDocument();
    });
  });

  describe('delete a request', () => {
    it('asks first and keeps it when cancelled', async () => {
      seed(sampleRequest());
      const { user } = await open();
      await chooseFromMenu(user, 'Más acciones de Cerámica de prueba', 'Borrar solicitud');
      const dialog = screen.getByRole('alertdialog', { name: 'Borrar solicitud Cerámica de prueba' });
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(saved()).toHaveLength(1);

      await chooseFromMenu(user, 'Más acciones de Cerámica de prueba', 'Borrar solicitud');
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar solicitud' }));
      expect(saved()).toHaveLength(0);
      expect(await screen.findByRole('heading', { name: 'Todavía no pides cotizaciones' })).toBeInTheDocument();
    });
  });

  describe('edit a request', () => {
    it('changes the name and the dates', async () => {
      seed(sampleRequest());
      const { user } = await open();
      await user.click(screen.getByRole('button', { name: 'Editar solicitud' }));
      const name = screen.getByRole('textbox', { name: 'Nombre' });
      await user.clear(name);
      await user.type(name, 'Cerámica del módulo B');
      fireEvent.change(screen.getByLabelText('Fecha límite de respuesta'), { target: { value: '2026-12-30' } });
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
      expect(saved()[0]).toMatchObject({ name: 'Cerámica del módulo B', responseDeadline: '2026-12-30', closingDate: '2027-01-17' });
    });
  });

  describe('several requests and the example', () => {
    const withExample = (): CotizacionesState => exampleState('2026-12-18');

    it('lists the requests with their progress and switches between them', async () => {
      seed(...withExample().requests);
      const { user } = await open();
      const list = screen.getByRole('list', { name: 'Solicitudes' });
      const buttons = within(list).getAllByRole('button');
      expect(buttons.length).toBe(withExample().requests.length);
      expect(buttons.map((button) => button.textContent).slice(0, 2)).toEqual([
        'Terminaciones: cerámica de pisoMateriales5 de 5 con precio',
        'Especialidad: instalaciones sanitariasEspecialidad3 de 5 con precio',
      ]);
      expect(within(screen.getByTestId('project-note')).getByText('5 de 5 con precio')).toBeInTheDocument();

      await user.click(within(list).getByRole('button', { name: /instalaciones sanitarias/ }));
      expect(screen.getByRole('heading', { level: 2, name: 'Especialidad: instalaciones sanitarias' })).toBeInTheDocument();
      expect(within(screen.getByTestId('project-note')).getByText('3 de 5 con precio')).toBeInTheDocument();
      // Two days left and two items without price: the board warns.
      expect(screen.getByRole('alert')).toHaveTextContent('Quedan 2 días para el plazo de respuesta y faltan 2 ítems sin precio.');
    });

    it('shows the example only when the store has it as seed, with generic names', async () => {
      setCotizacionesStore(createLocalStorageCotizacionesStore(localStorage, { seed: () => withExample() }));
      const { user } = await open();
      expect(screen.getByRole('heading', { level: 2, name: 'Terminaciones: cerámica de piso' })).toBeInTheDocument();
      await goTo(user, 'Invitados');
      const list = screen.getByRole('list', { name: 'Invitados' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(3);
      expect(within(list).getByText('Proveedor Uno')).toBeInTheDocument();
      expect(within(list).getByRole('combobox', { name: 'Estado de Proveedor Tres' })).toHaveValue('sin-respuesta');
    });

    it('uses the app store: the example is there in the simulated app and only in its sample projects', async () => {
      localStorage.clear();
      setCotizacionesStore(null);
      const user = userEvent.setup();
      const sample = renderApp(paths.cotizaciones(MOCK_SEED.projectId));
      await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' });
      if (IS_MOCK) {
        expect(await screen.findByRole('heading', { level: 2, name: 'Terminaciones: cerámica de piso' })).toBeInTheDocument();
        await goTo(user, 'Comparativo');
        expect(screen.getAllByText('Sin precio').length).toBeGreaterThan(0);
      } else {
        expect(screen.getByRole('heading', { name: 'Todavía no pides cotizaciones' })).toBeInTheDocument();
      }
      sample.unmount();

      // A project created by hand never gets the example, with the simulation on or off.
      renderApp(paths.cotizaciones('creado-a-mano'), { client: fixtureClient({ getProject: async () => ({ id: 'creado-a-mano', name: 'Proyecto nuevo', created_at: '2026-12-18T15:00:00Z' }) }) });
      await screen.findByRole('heading', { level: 1, name: 'Proyecto nuevo' });
      expect(screen.getByRole('heading', { name: 'Todavía no pides cotizaciones' })).toBeInTheDocument();
    });

    it('a project without the example starts empty', async () => {
      await open();
      expect(screen.queryByRole('list', { name: 'Solicitudes' })).not.toBeInTheDocument();
    });

    it('does not save the example just by looking at it', async () => {
      setCotizacionesStore(createLocalStorageCotizacionesStore(localStorage, { seed: () => withExample() }));
      await open();
      await waitFor(() => expect(localStorage.getItem(`gw:cotizaciones:${PROJECT_ID}`)).toBeNull());
    });
  });
});
