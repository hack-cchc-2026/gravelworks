import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../../app/paths';
import { setPriceStore } from '../../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../../itemizado/testData';
import { setMaterialesStore } from '../../materiales/store';
import { renderApp } from '../../test/utils';
import type { QuoteRequest } from '../model';
import { createLocalStorageCotizacionesStore, readState, setCotizacionesStore, type CotizacionesStore } from '../store';
import { invitee, item, sampleRequest } from '../testData';
import { createLocalStorageAjustesStore, setAjustesStore, type AjustesStore } from './ajustes';

let store: CotizacionesStore;
let ajustes: AjustesStore;

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setMaterialesStore(null);
  store = createLocalStorageCotizacionesStore(localStorage);
  ajustes = createLocalStorageAjustesStore(localStorage);
  setCotizacionesStore(store);
  setAjustesStore(ajustes);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  setCotizacionesStore(null);
  setAjustesStore(null);
  setPriceStore(null);
  setMaterialesStore(null);
});

const saved = (): QuoteRequest[] => store.get(PROJECT_ID).requests;

function seed(notes: string, over: Partial<QuoteRequest> = {}) {
  const request = sampleRequest({
    items: [item('a', 'Cerámica', { quantity: 1 }), item('b', 'Adhesivo')],
    invitees: [
      invitee('A', 'Proveedor A', 'cotizo', { a: 13_045_000 }, { notes, receivedAt: '2026-12-18' }),
      invitee('B', 'Proveedor B', 'cotizo', { a: 13_500_000 }, { notes: 'IVA incluido', receivedAt: '2026-12-18' }),
    ],
    ...over,
  });
  store.update(PROJECT_ID, () => ({ requests: [request] }));
}

async function open(section?: string) {
  const user = userEvent.setup();
  const view = renderApp(paths.cotizaciones(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' });
  if (section) await user.click(await screen.findByRole('button', { name: section }));
  return { ...view, user };
}

/** Opens the dialog with the notes of the invitee shown in Precios. */
async function openNotes(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Condiciones' }));
  return within(screen.getByRole('dialog'));
}

const notesField = () => screen.getByLabelText('Notas y condiciones de la cotización');

describe('notes of a quote', () => {
  it('saves the notes of the invitee and reads them under the text', async () => {
    seed('');
    const { user } = await open('Precios');
    expect(screen.getByText('Sin condiciones')).toBeInTheDocument();
    await openNotes(user);
    fireEvent.change(notesField(), { target: { value: 'Oferta válida por 10 días. No incluye flete.' } });
    expect(saved()[0].invitees[0].notes).toBe('Oferta válida por 10 días. No incluye flete.');
    const tags = within(screen.getByRole('list', { name: 'Condiciones leídas' }));
    expect(tags.getByRole('button', { name: /Validez: 10 días corridos/ })).toBeInTheDocument();
    expect(tags.getByRole('button', { name: /No incluye: flete/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Listo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('2 condiciones leídas')).toBeInTheDocument();
  });

  it('shows the piece of the text of a tag when the cursor passes over it', async () => {
    seed('Precios netos. Oferta válida por 10 días.');
    const { user } = await open('Precios');
    await openNotes(user);
    await user.hover(screen.getByRole('button', { name: /Validez: 10 días corridos/ }));
    const text = screen.getByLabelText('Texto con las condiciones marcadas');
    expect(text.querySelector('mark.is-active')?.textContent).toBe('válida por 10 días');
    expect(text.textContent).toBe('Precios netos. Oferta válida por 10 días.');
  });

  it('corrects the value that was read, and goes back to it only after asking', async () => {
    seed('Oferta válida por 10 días.');
    const { user } = await open('Precios');
    await openNotes(user);
    await user.click(screen.getByRole('button', { name: /Validez: 10 días corridos/ }));
    const editor = screen.getByRole('group', { name: 'Corregir Validez: 10 días corridos' });
    expect(editor).toHaveTextContent('Dice: «válida por 10 días»');
    expect(editor).toHaveTextContent('Vence el 28-12-2026');
    await user.clear(within(editor).getByLabelText('Días de validez'));
    await user.type(within(editor).getByLabelText('Días de validez'), '20');
    await user.click(within(editor).getByRole('button', { name: 'Guardar valor' }));
    expect(screen.getByRole('button', { name: /Validez: 20 días corridos/ })).toHaveTextContent('corregida');
    expect(saved()[0].invitees[0].notes).toBe('Oferta válida por 10 días.');

    await user.click(screen.getByRole('button', { name: /Validez: 20 días corridos/ }));
    await user.click(screen.getByRole('button', { name: 'Volver al valor leído' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('button', { name: /Validez: 10 días corridos/ })).toBeInTheDocument();
  });

  it('does not accept a value that is not a number above zero', async () => {
    seed('Dólar a 950');
    const { user } = await open('Precios');
    await openNotes(user);
    await user.click(screen.getByRole('button', { name: /Dólar a \$950/ }));
    const editor = screen.getByRole('group', { name: /Corregir/ });
    await user.clear(within(editor).getByLabelText('Valor en pesos'));
    await user.type(within(editor).getByLabelText('Valor en pesos'), 'abc');
    await user.click(within(editor).getByRole('button', { name: 'Guardar valor' }));
    expect(within(editor).getByRole('alert')).toHaveTextContent('Escribe un número mayor que 0.');
  });

  it('marks «No es una condición» only after asking, and reads it again on request', async () => {
    seed('No incluye flete.');
    const { user } = await open('Precios');
    await openNotes(user);
    await user.click(screen.getByRole('button', { name: /No incluye: flete/ }));
    await user.click(screen.getByRole('button', { name: 'No es una condición' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: /No incluye: flete/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'No es una condición' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'No es condición' }));
    expect(screen.queryByRole('button', { name: /No incluye: flete/ })).not.toBeInTheDocument();
    expect(screen.getByText('No se leyó ninguna condición en este texto.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Volver a leerlas' }));
    expect(screen.getByRole('button', { name: /No incluye: flete/ })).toBeInTheDocument();
  });

  it('never touches a price', async () => {
    seed('Oferta válida por 10 días. Dólar a 950. Precios referenciales.');
    const { user } = await open('Precios');
    await openNotes(user);
    await user.click(screen.getByRole('button', { name: /Dólar a \$950/ }));
    expect(saved()[0].invitees[0].prices).toEqual({ a: 13_045_000 });
  });
});

/** The screen itself, without the panel of the agent beside it, that also lists what the Orquestador proposes. */
const page = () => within(document.querySelector<HTMLElement>('.gw-agent-frame__page') ?? document.body);

describe('alerts', () => {
  it('shows in the board an offer that expires before the close, and remembers a dismissal', async () => {
    seed('Oferta válida por 10 días.', { closingDate: '2027-01-17' });
    const view = await open();
    const alerts = within(await screen.findByRole('region', { name: /Alertas de las condiciones/ }));
    expect(alerts.getByText('La cotización de Proveedor A vence el 28-12, antes del cierre del 17-01. Pide extender la validez.')).toBeInTheDocument();

    await view.user.click(alerts.getByRole('button', { name: /Descartar alerta: La cotización de Proveedor A vence/ }));
    const dialog = screen.getByRole('alertdialog', { name: 'Descartar alerta' });
    await view.user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(page().getByText(/Proveedor A vence el 28-12/)).toBeInTheDocument();

    await view.user.click(screen.getByRole('button', { name: /Descartar alerta: La cotización de Proveedor A vence/ }));
    await view.user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Descartar' }));
    expect(page().queryByText(/Proveedor A vence el 28-12/)).not.toBeInTheDocument();

    view.unmount();
    await open();
    expect(page().queryByText(/Proveedor A vence el 28-12/)).not.toBeInTheDocument();
  });

  it('asks for the rate of today, without a default, and then compares it', async () => {
    seed('Precios considerados con dólar a 950.');
    const { user } = await open();
    const field = screen.getByLabelText('Dólar de hoy');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', 'Ingresa el valor de hoy');
    expect(page().queryByText(/hoy está a/)).not.toBeInTheDocument();

    await user.type(field, '980');
    await user.tab();
    expect(await screen.findByText('Proveedor A cotizó con dólar a 950; hoy está a 980: +3,2 %, unos +$412.000 en sus ítems.')).toBeInTheDocument();
    expect(ajustes.get(PROJECT_ID).tiposDeCambio).toEqual({ USD: 980 });
  });

  it('puts an icon next to the supplier in the comparison, with the detail of its alerts', async () => {
    seed('No incluye flete a obra.');
    const { user } = await open('Comparativo');
    const icon = screen.getByRole('button', { name: '1 alerta de las condiciones de Proveedor A' });
    expect(page().queryByText(/Proveedor A no incluye flete a obra/)).not.toBeInTheDocument();
    await user.click(icon);
    expect(icon).toHaveAttribute('aria-expanded', 'true');
    expect(page().getByText('Proveedor A no incluye flete a obra. Considéralo al comparar con las otras cotizaciones.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /alertas? de las condiciones de Proveedor B/ })).not.toBeInTheDocument();
  });

  it('warns in the comparison when the quotes do not count IVA the same way', async () => {
    seed('Valores netos.');
    await open('Comparativo');
    expect(page().getByText(/Las cotizaciones no cuentan el IVA igual: valores netos en Proveedor A y con IVA en Proveedor B/)).toBeInTheDocument();
  });
});

describe('quotes saved before the notes existed', () => {
  it('still read, with no notes and nothing else changed', () => {
    const before = JSON.stringify({
      requests: [
        {
          id: 'r',
          kind: 'materiales',
          name: 'Antigua',
          closingDate: '2027-01-17',
          confirmBy: '2026-12-21',
          responseDeadline: '2026-12-23',
          items: [],
          invitees: [{ id: 'A', name: 'Proveedor A', contact: '', status: 'cotizo', receivedAt: '2026-12-18', prices: { a: 100 } }],
        },
      ],
    });
    const state = readState(before);
    expect(state?.requests[0].invitees[0]).toEqual({ id: 'A', name: 'Proveedor A', contact: '', status: 'cotizo', receivedAt: '2026-12-18', prices: { a: 100 } });
    const withNotes = readState(before.replace('"prices"', '"notes":"Válida por 15 días","prices"'));
    expect(withNotes?.requests[0].invitees[0].notes).toBe('Válida por 15 días');
  });
});
