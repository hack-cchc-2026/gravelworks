import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { getCarteraStore, setCarteraStore } from '../cartera/store';
import { todayDay } from '../gestion/dates';
import { INMOBILIARIA } from '../help/content';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { ejemploCadena } from './ejemplo';
import { inmobiliariaKey, readCadena, resetInmobiliariaStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setCarteraStore(null);
  resetInmobiliariaStore();
});

const stagesGroup = () => screen.getByRole('group', { name: 'Etapas del proyecto' });
const saved = () => readCadena(localStorage.getItem(inmobiliariaKey(PROJECT_ID)));

function seed() {
  localStorage.setItem(inmobiliariaKey(PROJECT_ID), JSON.stringify(ejemploCadena(todayDay())));
}

async function open(view?: string) {
  const view$ = renderApp(paths.inmobiliaria(PROJECT_ID, view), { client: fixtureClient() });
  await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
  return { ...view$, user: userEvent.setup() };
}

describe('the head of the project', () => {
  it('keeps three stages on a project without a chain and without award', async () => {
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
    expect(within(stagesGroup()).getAllByRole('button').map((button) => button.textContent)).toEqual(['Medir', 'Presupuestar', 'Licitar']);
  });

  it('adds «Desarrollar» once the study is awarded, and when there is a chain', async () => {
    getCarteraStore().setEstado(PROJECT_ID, 'adjudicada');
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
    expect(within(stagesGroup()).getAllByRole('button').map((button) => button.textContent)).toEqual(['Medir', 'Presupuestar', 'Licitar', 'Desarrollar']);
  });

  it('marks Desarrollar with its one tab on the chain screen', async () => {
    seed();
    await open();
    expect(within(stagesGroup()).getByRole('button', { name: 'Desarrollar', pressed: true })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Secciones del proyecto' })).getAllByRole('link').map((link) => link.textContent)).toEqual(['Cadena de valor']);
  });
});

describe('creating the chain from the award', () => {
  it('offers to create it, carries the budget and the term of the study, and saves only after confirming', async () => {
    getPriceStore().set(PROJECT_ID, 'c-radier', 'areaNoBackouts.SM', 10000);
    const { user } = await open();
    expect(await screen.findByRole('heading', { name: 'Esta obra aún no tiene cadena de valor' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crear cadena desde la adjudicación' }));

    const dialog = await screen.findByRole('dialog', { name: 'Crear cadena desde la adjudicación' });
    expect(within(dialog).getByText(/Presupuesto adjudicado:/).parentElement).toHaveTextContent('$512.325');
    expect(within(dialog).getByText(/Plazo:/).parentElement).toHaveTextContent('12 meses');
    expect(within(dialog).getByText(/no tiene una carta Gantt de obra/)).toBeInTheDocument();
    expect(saved()).toBeNull();

    // The contractor is required.
    await user.click(within(dialog).getByRole('button', { name: 'Crear cadena' }));
    expect(within(dialog).getByText('Escribe quién se adjudicó la obra.')).toBeInTheDocument();
    expect(saved()).toBeNull();

    await user.type(within(dialog).getByRole('textbox', { name: 'Constructora adjudicada' }), 'Constructora Ficticia');
    await user.click(within(dialog).getByRole('button', { name: 'Crear cadena' }));
    await waitFor(() => expect(saved()).not.toBeNull());
    expect(saved()).toMatchObject({ adjudicacion: { monto: 512_325, plazoMeses: 12, contratista: 'Constructora Ficticia', origen: 'estudio' } });
    expect(await screen.findByRole('list', { name: 'Etapas de la cadena' })).toBeInTheDocument();
    expect(saved()?.hitos.length).toBe(23);
  });

  it('cancels without saving anything', async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Crear cadena desde la adjudicación' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(saved()).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('from the list of projects', () => {
  it('offers to create the chain when a study is marked as awarded, and only if it has none', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.projects(), { client: fixtureClient({ listProjects: async () => [{ id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-18T15:00:00Z' }] }) });
    const row = (await screen.findByRole('link', { name: /Sede vecinal Pudahuel/ })).closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Estado y responsable de Sede vecinal Pudahuel' }));
    await user.selectOptions(within(row).getByLabelText('Estado'), 'enviada');
    expect(screen.queryByRole('link', { name: 'Crear cadena desde la adjudicación' })).not.toBeInTheDocument();
    await user.selectOptions(within(row).getByLabelText('Estado'), 'adjudicada');
    expect(await screen.findByRole('status')).toHaveTextContent('quedó como Adjudicada');
    await user.click(screen.getByRole('link', { name: 'Crear cadena desde la adjudicación' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.inmobiliaria(PROJECT_ID)));
    expect(saved()).toBeNull();
  });
});

describe('Cadena', () => {
  it('shows the seven stages as a line with their state in words, the late milestone and its alert', async () => {
    seed();
    await open();
    const line = await screen.findByRole('list', { name: 'Etapas de la cadena' });
    expect(within(line).getAllByRole('listitem')).toHaveLength(7);
    const alerts = within(screen.getByRole('region', { name: 'Alertas de la cadena' })).getByRole('list');
    expect(within(alerts).getByText(/«Seguro de la obra recibido» lleva 18 días de atraso/)).toBeInTheDocument();
    const inicio = screen.getByRole('region', { name: 'Adjudicación y contrato' });
    expect(within(inicio).getAllByText('Atrasado').length).toBeGreaterThan(0);
    expect(screen.getByText('Avance de la cadena').parentElement).toHaveTextContent('8 de 23 hitos');
  });

  it('marks a milestone as met and saves it', async () => {
    seed();
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Marcar cumplido «Seguro de la obra recibido»' }));
    await waitFor(() => expect(saved()?.hitos.find((hito) => hito.titulo === 'Seguro de la obra recibido')).toMatchObject({ estado: 'cumplido', real: todayDay() }));
    expect(screen.queryByText(/«Seguro de la obra recibido» lleva/)).not.toBeInTheDocument();
  });

  it('asks before removing a milestone', async () => {
    seed();
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Editar «Libro de obra abierto»' }));
    await user.click(screen.getByRole('button', { name: 'Quitar hito' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Quitar el hito' });
    await user.click(within(ask).getByRole('button', { name: 'Cancelar' }));
    expect(saved()?.hitos.some((hito) => hito.titulo === 'Libro de obra abierto')).toBe(true);
  });
});

describe('Estados de pago', () => {
  it('lists the estados with the retention, the órdenes and the approved contract', async () => {
    seed();
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Estados de pago' }));
    const table = await screen.findByRole('table', { name: 'Estados de pago de la constructora' });
    const rows = within(table).getAllByRole('row');
    // Header, two estados and the total.
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByText('$9.000.000')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Órdenes de cambio' })).toBeInTheDocument();
    expect(screen.getByText('1 esperan tu respuesta')).toBeInTheDocument();
  });

  it('approves an orden and the contract grows', async () => {
    seed();
    const { user } = await open('pagos');
    await user.click(await screen.findByRole('button', { name: 'Aprobar la orden 1' }));
    await waitFor(() => expect(saved()?.ordenes[0].estado).toBe('aprobada'));
    expect(screen.getByText('Contrato vigente').parentElement).toHaveTextContent('$2.445 millones');
  });

  it('asks before removing an estado de pago and keeps it when cancelled', async () => {
    seed();
    const { user } = await open('pagos');
    await user.click(await screen.findByRole('button', { name: 'Quitar el estado de pago 2' }));
    const ask = await screen.findByRole('alertdialog');
    await user.click(within(ask).getByRole('button', { name: 'Cancelar' }));
    expect(saved()?.pagos).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Quitar el estado de pago 2' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitar estado de pago' }));
    await waitFor(() => expect(saved()?.pagos).toHaveLength(1));
  });

  it('adds an estado de pago as a draft with its number', async () => {
    seed();
    const { user } = await open('pagos');
    await user.click(await screen.findByRole('button', { name: 'Nuevo estado de pago' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo estado de pago' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Monto bruto del período, sin IVA ($)' }), '150000000');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar como borrador' }));
    await waitFor(() => expect(saved()?.pagos).toHaveLength(3));
    expect(saved()?.pagos[2]).toMatchObject({ numero: 3, bruto: 150_000_000, estado: 'borrador' });
  });
});

describe('Ventas', () => {
  it('shows 40 % of the units promised, the cash flow and the margin', async () => {
    seed();
    await open('ventas');
    expect(await screen.findByText('Unidades promesadas o más')).toBeInTheDocument();
    expect(screen.getByText('8 de 20')).toBeInTheDocument();
    expect(screen.getByText('40 % de las unidades')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Flujo de caja del mandante por mes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Margen proyectado' })).toBeInTheDocument();
  });

  it('moves a unit along its sale and keeps the days', async () => {
    seed();
    const { user } = await open('ventas');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Estado de Depto 101' }), 'escriturada');
    await waitFor(() => expect(saved()?.unidades[0]).toMatchObject({ estado: 'escriturada' }));
  });
});

describe('Postventa', () => {
  it('shows the three legal guarantees, with the law in the help and the years as editable assumptions', async () => {
    seed();
    const { user } = await open('postventa');
    const table = await screen.findByRole('table', { name: 'Garantías legales y su vencimiento' });
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Estructura soportante'), expect.stringContaining('Elementos constructivos e instalaciones'), expect.stringContaining('Terminaciones y acabados')]),
    );
    // The law goes in the help (?) of the top bar, not in the view.
    expect(screen.queryByText(/Artículo 18 de la Ley General de Urbanismo y Construcciones/)).not.toBeInTheDocument();
    expect(INMOBILIARIA.map((section) => section.text).join(' ')).toMatch(/Artículo 18 de la Ley General de Urbanismo y Construcciones/);
    // Still no recepción: the guarantees do not run, and it says so in words.
    expect(within(table).getAllByText('Aún no corre').length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText('Recepción municipal definitiva'), todayDay());
    await waitFor(() => expect(saved()?.recepcionDefinitiva).toBe(todayDay()));
    expect(within(table).getAllByText('Vigente').length).toBe(2);
  });

  it('adds a claim, closes it, and asks before removing it', async () => {
    seed();
    const { user } = await open('postventa');
    await user.click(await screen.findByRole('button', { name: 'Nuevo reclamo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo reclamo' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Qué falla' }), 'Humedad en el cielo');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar reclamo' }));
    await waitFor(() => expect(saved()?.reclamos).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Cerrar el reclamo «Humedad en el cielo»' }));
    await waitFor(() => expect(saved()?.reclamos[0].cierre).toBe(todayDay()));
    await user.click(screen.getByRole('button', { name: 'Quitar el reclamo «Humedad en el cielo»' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
    expect(saved()?.reclamos).toHaveLength(1);
  });
});

describe('writing of the screen', () => {
  it('has no ellipsis, no «Pronto», no «sin dato» and no emoji in any view', async () => {
    seed();
    const { user, container } = await open();
    const check = () => {
      const text = container.textContent ?? '';
      expect(text).not.toMatch(/…|\.\.\.|pronto|sin dato/i);
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    };
    await screen.findByRole('list', { name: 'Etapas de la cadena' });
    check();
    for (const name of ['Estados de pago', 'Ventas', 'Postventa']) {
      await user.click(screen.getByRole('button', { name }));
      await screen.findAllByRole('table');
      check();
    }
  });
});
