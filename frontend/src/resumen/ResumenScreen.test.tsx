import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { entregable } from '../entregables/testData';
import { buildFlujo, DEFAULT_PARAMS } from '../flujo/model';
import { formatMoney } from '../itemizado/money';
import { setPriceStore } from '../itemizado/prices';
import { MURO_LM, MURO_SM, PAGES, PROJECT_ID, RADIER, CIELO, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { addDays, todayDay } from './days';
import { setGestionBridge } from './sources/gestion';
import { createLocalStorageLevelsStore, getLevelsStore, setLevelsStore } from '../vista3d/building/store';

// jsdom has no WebGL: the preview, which loads three.js, is replaced by a box that names its project.
vi.mock('../vista3d/preview/ModelPreview', () => ({
  ModelPreview: (props: { projectId: string; className: string }) => <div data-testid="vista-previa" data-project={props.projectId} className={props.className} />,
}));

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  // No Gestión in the app: its blocks come from the key in the browser, as before it is merged.
  setGestionBridge({ read: () => null, writer: null });
});

afterEach(() => {
  setGestionBridge(null);
  setLevelsStore(null);
  vi.unstubAllGlobals();
});

const save = (key: string, value: unknown) => localStorage.setItem(`${key}:${PROJECT_ID}`, JSON.stringify(value));
const savePrices = (prices: Record<string, number>) => save('gw:prices', { prices, currency: 'CLP' });
const card = (name: string) => screen.findByRole('region', { name }, { timeout: 5000 });

const open = () => renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });

const TODAY = todayDay();
const gestion = (extra: object = {}) => ({
  fechas: { cierre: addDays(TODAY, 9), consultas: null, respuestas: null, visita: null, boleta: { monto: null, vigenciaExigida: null, emision: TODAY, duracion: 40 } },
  equipo: [{ id: 'e1', nombre: 'Ana Rojas', area: 'Estudios', contacto: '', responsableEstudio: true }],
  tareas: [
    { id: 't1', titulo: 'Balance al día', area: 'Contabilidad y finanzas', responsableId: 'e1', fecha: addDays(TODAY, -2), estado: 'en-curso', entregado: '' },
    { id: 't2', titulo: 'Programa de obra', area: 'Estudios', responsableId: 'e1', fecha: addDays(TODAY, 2), estado: 'pendiente', entregado: '' },
    { id: 't3', titulo: 'Declaración jurada', area: 'Legal', responsableId: null, fecha: addDays(TODAY, 20), estado: 'entregada', entregado: 'declaracion.pdf' },
  ],
  ...extra,
});

describe('ResumenScreen', () => {
  it('has its own link, before the stages, marked in the route resumen', async () => {
    open();
    await card('Avance de Medir');
    expect(screen.getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');
    // The summary is outside the stages: none is pressed and there are no tabs.
    expect(within(screen.getByRole('group', { name: 'Etapas del proyecto' })).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
  });

  it('counts the sheets with a measurement and the measurements by kind', async () => {
    open();
    const medir = await card('Avance de Medir');
    expect(within(medir).getByRole('progressbar', { name: 'Hojas con al menos una medición' })).toHaveAttribute('aria-valuetext', '2 de 2 (100 %)');
    const kinds = within(medir).getByRole('list', { name: 'Mediciones por tipo' });
    expect(within(kinds).getByText('Lineal').closest('li')).toHaveTextContent('1');
    expect(within(kinds).getByText('Área').closest('li')).toHaveTextContent('2');
  });

  it('counts the partidas with price and calls the total partial while some are missing', async () => {
    savePrices({ [MURO_LM]: 15_000 });
    open();
    const presupuestar = await card('Avance de Presupuestar');
    expect(within(presupuestar).getByRole('progressbar', { name: 'Filas del itemizado con precio' })).toHaveAttribute('aria-valuetext', '1 de 4 (25 %)');
    expect(presupuestar).toHaveTextContent('$1.500.000');
    expect(within(presupuestar).getByText('parcial')).toBeInTheDocument();
  });

  it('leaves out the blocks of modules that are not there, and never writes a placeholder', async () => {
    open();
    await card('Avance de Medir');
    expect(screen.queryByRole('region', { name: 'Avance de Licitar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Próximas fechas y tareas' })).not.toBeInTheDocument();
    expect(screen.queryByText(/pronto|sin dato/i)).not.toBeInTheDocument();
  });

  it('alerts the partidas without price once, with no count apart from the text, and says nothing is open when every partida has one', async () => {
    const first = open();
    const alerts = await card('Alertas');
    expect(within(alerts).getByRole('link', { name: '4 filas del itemizado sin precio' })).toHaveAttribute('href', paths.itemizado(PROJECT_ID));
    first.unmount();

    savePrices({ [MURO_LM]: 1, [MURO_SM]: 1, [RADIER]: 1, [CIELO]: 1 });
    open();
    // The partidas have price now: only the alert of the review is left (the percentages and the materials are assumed).
    const left = await card('Alertas');
    await waitFor(() => expect(within(left).queryByRole('link', { name: /sin precio/ })).not.toBeInTheDocument());
    expect(within(left).getByRole('link', { name: /^Revisión: .*supuestos? abiertos?/ })).toHaveAttribute('href', paths.revision(PROJECT_ID));
  });

  it('shows the plans with their code and revision, each opening its editor, and the card of the 3D view', async () => {
    const client = fixtureClient({
      listPages: async () => [
        { ...PAGES[0], name: 'A-101 Planta (rev. A)' },
        { ...PAGES[1], name: 'A-101 Planta (rev. B)' },
      ],
    });
    renderApp(paths.resumen(PROJECT_ID), { client });
    const planos = await card('Planos');
    const links = within(planos).getAllByRole('link', { name: /^Abrir / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([paths.page(PROJECT_ID, 'pg-101'), paths.page(PROJECT_ID, 'pg-102')]);
    expect(links[0]).toHaveTextContent('A-101');
    expect(links[0]).toHaveTextContent('Rev. A');
    expect(links[1]).toHaveTextContent('Rev. B');

    expect(within(await card('Modelo 3D')).getByRole('link', { name: 'Abrir 3D' })).toHaveAttribute('href', paths.vista3d(PROJECT_ID));
    // A newer revision of A-101 is out and nobody marked the old one as replaced.
    expect(within(await card('Alertas')).getByRole('link', { name: /1 hoja con revisión nueva/ })).toHaveAttribute('href', paths.versiones(PROJECT_ID));
  });

  it('opens the 3D view from its card', async () => {
    const { router } = open();
    await act(async () => userEvent.setup().click(within(await card('Modelo 3D')).getByRole('link', { name: 'Abrir 3D' })));
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.vista3d(PROJECT_ID)));
  });

  it('without WebGL the 3D card stays a link and the preview is not loaded', async () => {
    open();
    const model = await card('Modelo 3D');
    expect(within(model).queryByTestId('vista-previa')).not.toBeInTheDocument();
    expect(model).toHaveTextContent('Lo que mediste, levantado con el alto o el espesor de cada partida.');
  });

  it('turns the model inside the 3D card when the browser draws 3D', async () => {
    vi.stubGlobal('WebGLRenderingContext', class {});
    open();
    const preview = await within(await card('Modelo 3D')).findByTestId('vista-previa');
    expect(preview).toHaveAttribute('data-project', PROJECT_ID);
    expect(preview).toHaveClass('gw-resumen__model');
  });

  it('with the levels of the building set, the 3D card opens the building', async () => {
    setLevelsStore(createLocalStorageLevelsStore(null));
    getLevelsStore().set(PROJECT_ID, { levels: [{ id: 'n1', name: 'Primer nivel', pageId: 'pg-101', zone: null, refs: [], elevation: 0, conditionIds: null }] });
    open();
    const model = await card('Modelo 3D');
    expect(within(model).getByRole('link', { name: 'Abrir 3D' })).toHaveAttribute('href', `${paths.vista3d(PROJECT_ID)}?vista=edificio`);
    expect(model).toHaveTextContent('El edificio con todos sus niveles');
  });

  it('shows the dates, the tasks and the tender blocks once Gestión, Cotizaciones and Aclaraciones have something', async () => {
    save('gw:gestion', gestion());
    save('gw:cotizaciones', {
      requests: [
        {
          id: 'r1',
          kind: 'materiales',
          closingDate: addDays(TODAY, 9),
          confirmBy: addDays(TODAY, -3),
          responseDeadline: addDays(TODAY, 4),
          items: [{ id: 'i1' }, { id: 'i2' }, { id: 'i3' }],
          invitees: [
            { id: 'v1', status: 'cotizo', prices: { i1: 100, i2: 200 } },
            { id: 'v2', status: 'sin-respuesta', prices: {} },
          ],
        },
      ],
    });
    const aclaracion = (id: string, stillOpen: boolean, applied: object | null) => ({ id, reference: id, date: '2026-12-10', text: 't', origin: 'propia', queryId: null, queryLabel: null, stillOpen, links: [{ conditionId: 'c', conditionName: 'Muro', cambio: { kind: 'revisar' }, applied }], createdAt: '' });
    save('gw:aclaraciones', { items: [aclaracion('a1', true, { at: 'x', from: null, rows: [] }), aclaracion('a2', false, { at: 'x', from: null, rows: [] })] });
    open();

    const licitar = await card('Avance de Licitar');
    expect(within(licitar).getByRole('progressbar', { name: 'Tareas entregadas' })).toHaveAttribute('aria-valuetext', '1 de 3 (33 %)');
    expect(within(licitar).getByRole('progressbar', { name: 'Cotizaciones con precio' })).toHaveAttribute('aria-valuetext', '2 de 3 (66 %)');
    expect(within(licitar).getByText('aclaración abierta').parentElement).toHaveTextContent('1');

    const dates = await card('Próximas fechas y tareas');
    const labels = within(dates).getAllByRole('link').map((link) => link.textContent ?? '');
    // The late task comes first; the close and the expiry of the boleta (in 40 days) are there; the delivered one is not.
    expect(labels[0]).toContain('Balance al día');
    expect(labels[0]).toContain('Ana Rojas');
    expect(labels[0]).toContain('En curso');
    expect(labels[0]).toContain('Vencida');
    expect(labels.some((label) => label.includes('Cierre de la licitación'))).toBe(true);
    expect(labels.some((label) => label.includes('Vence la boleta de garantía'))).toBe(true);
    expect(labels.some((label) => label.includes('Declaración jurada'))).toBe(false);
  });

  it('links each alert to its tab', async () => {
    save('gw:gestion', gestion());
    save('gw:cotizaciones', {
      requests: [{ id: 'r1', kind: 'materiales', closingDate: addDays(TODAY, 9), confirmBy: addDays(TODAY, 1), responseDeadline: addDays(TODAY, 4), items: [{ id: 'i1' }], invitees: [{ id: 'v1', status: 'sin-respuesta', prices: {} }] }],
    });
    open();
    const alerts = await card('Alertas');
    const href = (name: RegExp) => within(alerts).getByRole('link', { name }).getAttribute('href');
    expect(href(/1 tarea vencida/)).toBe(`/projects/${PROJECT_ID}/gestion`);
    expect(href(/1 tarea vence en 3 días o menos/)).toBe(`/projects/${PROJECT_ID}/gestion`);
    expect(href(/4 filas del itemizado sin precio/)).toBe(paths.itemizado(PROJECT_ID));
    expect(href(/1 invitado sin respuesta/)).toBe(`/projects/${PROJECT_ID}/cotizaciones`);
  });

  it('counts the deliverables ready out of the total and the overdue ones, with the link to the tab', async () => {
    save('gw:entregables', {
      items: [
        entregable('a', { estado: 'listo' }),
        entregable('b', { estado: 'entregado' }),
        entregable('c', { vencimiento: addDays(TODAY, -1) }),
      ],
    });
    open();
    const entregables = await card('Entregables');
    expect(within(entregables).getByRole('progressbar', { name: 'Entregables listos' })).toHaveAttribute('aria-valuetext', '2 de 3 (66 %)');
    expect(within(entregables).getByText('1 vencido')).toBeInTheDocument();
    expect(within(entregables).getByRole('link', { name: 'Ver entregables' })).toHaveAttribute('href', paths.entregables(PROJECT_ID));
  });

  it('shows the contract, the next estado de pago and the month half of it is in, as the Flujo de caja plan builds them', async () => {
    save('gw:flujo', { manualAmount: 120_000_000 });
    open();
    const flujo = await card('Flujo de caja');
    const plan = buildFlujo(120_000_000, DEFAULT_PARAMS, 'CLP');
    const first = plan.rows.find((row) => row.kind === 'estado');
    const half = plan.rows.find((row) => row.cumulative >= plan.contract / 2);
    expect(flujo).toHaveTextContent(formatMoney(plan.contract, 'CLP'));
    expect(within(flujo).getByText('escrito a mano')).toBeInTheDocument();
    expect(within(flujo).getByText('Próximo estado de pago, mes 1').closest('div')).toHaveTextContent(`${formatMoney(first?.net ?? NaN, 'CLP')}neto a recibir`);
    expect(within(flujo).getByText('El acumulado llega al 50 % del contrato').closest('div')).toHaveTextContent(`Mes ${half?.month}`);
    expect(within(flujo).getByRole('link', { name: 'Ver flujo' })).toHaveAttribute('href', paths.flujo(PROJECT_ID));
  });

  it('takes the contract from the budget, partial while some partidas have no price', async () => {
    savePrices({ [MURO_LM]: 15_000 });
    open();
    const flujo = await card('Flujo de caja');
    expect(within(flujo).getByText('parcial')).toBeInTheDocument();
    expect(within(flujo).queryByText('escrito a mano')).not.toBeInTheDocument();
  });

  it('says what to load in Entregables and Flujo de caja while they are empty', async () => {
    open();
    const entregables = await card('Entregables');
    expect(entregables).toHaveTextContent('Sin entregables todavía.');
    expect(within(entregables).getByRole('link', { name: 'Cargar entregables' })).toHaveAttribute('href', paths.entregables(PROJECT_ID));
    const flujo = screen.getByRole('region', { name: 'Flujo de caja' });
    expect(flujo).toHaveTextContent('Falta el monto del contrato.');
    expect(within(flujo).getByRole('link', { name: 'Ir a flujo de caja' })).toHaveAttribute('href', paths.flujo(PROJECT_ID));
  });

  it('without sheets says so and leaves out the plans and the 3D card', async () => {
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient({ listPages: async () => [], listConditions: async () => [], listQuantities: async () => [] }) });
    expect(await screen.findByText(/^Todavía no hay avance que mostrar/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Planos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Modelo 3D' })).not.toBeInTheDocument();
  });

  it('keeps what it counted, so the list of projects shows the same numbers', async () => {
    savePrices({ [MURO_LM]: 1 });
    open();
    await card('Avance de Presupuestar');
    await waitFor(() => expect(JSON.parse(localStorage.getItem(`gw:resumen:${PROJECT_ID}`) ?? 'null')).toMatchObject({ sheets: 2, medir: { done: 2, total: 2 }, presupuestar: { done: 1, total: 4 }, sinPrecio: 3 }));
  });

  it('goes from the summary to the sheets with the stage Medir', async () => {
    const { router } = open();
    await card('Avance de Medir');
    const stages = screen.getByRole('group', { name: 'Etapas del proyecto' });
    await act(async () => userEvent.setup().click(within(stages).getByRole('button', { name: 'Medir' })));
    await screen.findByRole('list', { name: 'Hojas' });
    expect(router.state.location.pathname).toBe(paths.project(PROJECT_ID));
  });
});
