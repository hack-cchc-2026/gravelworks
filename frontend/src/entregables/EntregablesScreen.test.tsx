import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { createLocalStorageGestionStore, setGestionStore } from '../gestion/store';
import { ejemplo } from '../gestion/testData';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { chooseFromMenu, openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { PLANTILLA_BASES } from './plantilla';
import { createLocalStorageEntregablesStore, setEntregablesStore } from './store';
import { entregable } from './testData';
import type { EntregablesState } from './types';

// The screen is big and role queries in jsdom are slow: on a loaded machine the default 15 s is not enough.
vi.setConfig({ testTimeout: 90_000 });

/** Only the date is pretended: real timers keep `findBy*` and user-event working. */
function pretendToday() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
}

const KEY = `gw:entregables:${PROJECT_ID}`;

beforeEach(() => {
  localStorage.clear();
  pretendToday();
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  setEntregablesStore(createLocalStorageEntregablesStore(localStorage));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
  setEntregablesStore(null);
});

/** The sample tender of Gestión: a team and a closing on 2027-01-02. */
function withTeam() {
  localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(ejemplo()));
}
const withItems = (state: EntregablesState) => localStorage.setItem(KEY, JSON.stringify(state));
const saved = (): EntregablesState => JSON.parse(localStorage.getItem(KEY) ?? 'null') as EntregablesState;

async function open() {
  const view = renderApp(paths.entregables(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
  return { ...view, user: userEvent.setup() };
}

const headerActions = () => within(screen.getByTestId('project-actions'));
const note = () => screen.getByTestId('project-note');
const rowOf = (name: string) => {
  const found = screen.getByText(name, { selector: '.gw-clamp' }).closest('li');
  if (!found) throw new Error(`no row ${name}`);
  return found;
};

describe('EntregablesScreen: encaje', () => {
  it('is a tab of Licitar right after Gestión, with its action and its ⋮ in the project head', async () => {
    await open();
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Gestión', 'Entregables', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']);
    expect(within(tabs).getByRole('link', { name: 'Entregables' })).toHaveAttribute('aria-current', 'page');
    expect(headerActions().getByRole('button', { name: 'Agregar entregable' })).toBeVisible();
    expect(headerActions().getByRole('button', { name: 'Más acciones' })).toBeVisible();
    expect(headerActions().queryByRole('button', { name: 'Cargar desde las bases' })).toBeNull();
    expect(note()).toHaveTextContent('Sin entregables todavía.');
  });
});

describe('EntregablesScreen: sin entregables', () => {
  it('explains what to do, offers both ways to start and says the reading is simulated', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 2, name: 'Todavía no hay entregables' })).toBeVisible();
    expect(screen.getByText('Lectura de bases simulada para la demo.')).toBeVisible();
    const empty = screen.getByRole('heading', { level: 2, name: 'Todavía no hay entregables' }).closest('.gw-empty') as HTMLElement;
    expect(within(empty).getByRole('button', { name: 'Cargar desde las bases' })).toBeVisible();
    expect(within(empty).getByRole('button', { name: 'Agregar entregable' })).toBeVisible();
  });
});

describe('EntregablesScreen: cargar desde las bases', () => {
  it('loads the template, pending, with expiry two days before the closing of Gestión, and says it is simulated', async () => {
    withTeam();
    const { user } = await open();
    await act(() => user.click(screen.getByRole('button', { name: 'Cargar desde las bases' })));

    for (const sobre of ['Sobre administrativo', 'Sobre técnico', 'Sobre económico']) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(sobre) })).toBeVisible();
    }
    const items = saved().items;
    expect(items).toHaveLength(PLANTILLA_BASES.length);
    expect(items.every((item) => item.vencimiento === '2026-12-31' && item.estado === 'pendiente' && item.origen === 'simulada')).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('Lectura de bases simulada para la demo');
    // The label stays after the notice goes away.
    expect(screen.getAllByText(/Lectura de bases simulada para la demo/).length).toBeGreaterThanOrEqual(2);
    const row = rowOf('Boleta de garantía de seriedad de la oferta');
    expect(within(row).getByText('Bases administrativas, punto 8.2')).toBeVisible();
    expect(within(row).getByText('31-12-2026')).toBeVisible();
    expect(note()).toHaveTextContent(`0 de ${PLANTILLA_BASES.length} listos`);
  });

  it('works from the ⋮ of the head and tells to set the closing when Gestión has none', async () => {
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones', 'Cargar desde las bases', screen.getByTestId('project-actions'));
    expect(screen.getByRole('status')).toHaveTextContent('Anota el cierre en Gestión');
    expect(saved().items.every((item) => item.vencimiento === null)).toBe(true);
    expect(within(rowOf('Oferta económica')).getByText('Sin vencimiento')).toBeVisible();
  });

  it('asks before replacing what is already there, and keeps it if the person cancels', async () => {
    withItems({ items: [entregable('a', { nombre: 'Mi documento' })] });
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones', 'Cargar desde las bases', screen.getByTestId('project-actions'));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/Ya hay 1 entregable/)).toBeVisible();
    expect(within(dialog).getByText('Lectura de bases simulada para la demo.')).toBeVisible();
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Cancelar' })));
    expect(saved().items.map((item) => item.nombre)).toEqual(['Mi documento']);

    await chooseFromMenu(user, 'Más acciones', 'Cargar desde las bases', screen.getByTestId('project-actions'));
    await act(() => user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reemplazar la lista' })));
    expect(saved().items).toHaveLength(PLANTILLA_BASES.length);
    expect(screen.queryByText('Mi documento')).toBeNull();
  });
});

describe('EntregablesScreen: agregar, editar y borrar', () => {
  it('adds one with the expiry two days before the closing, and needs a name', async () => {
    withTeam();
    const { user } = await open();
    await act(() => user.click(headerActions().getByRole('button', { name: 'Agregar entregable' })));
    const dialog = screen.getByRole('dialog', { name: 'Agregar entregable' });
    expect(within(dialog).getByLabelText('Vencimiento')).toHaveValue('2026-12-31');
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Guardar' })));
    expect(within(dialog).getByText('Falta el nombre.')).toBeVisible();

    await act(() => user.type(within(dialog).getByLabelText('Nombre'), 'Certificado de visita a terreno'));
    await act(() => user.type(within(dialog).getByLabelText('Requisito'), 'Firmado por la inspección'));
    await act(() => user.type(within(dialog).getByLabelText('Fuente en las bases'), 'Bases administrativas, punto 5'));
    await act(() => user.selectOptions(within(dialog).getByLabelText('Sobre'), 'tecnico'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Guardar' })));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved().items).toEqual([
      expect.objectContaining({ nombre: 'Certificado de visita a terreno', sobre: 'tecnico', vencimiento: '2026-12-31', estado: 'pendiente', origen: 'manual' }),
    ]);
    expect(screen.getByRole('heading', { level: 2, name: /Sobre técnico/ })).toBeVisible();
  });

  it('edits through the ⋮ and changes state and person from the row', async () => {
    withTeam();
    withItems({ items: [entregable('a', { nombre: 'Carta Gantt', sobre: 'tecnico', vencimiento: '2026-12-31' })] });
    const { user } = await open();
    const equipo = ejemplo().equipo;

    await act(() => user.selectOptions(screen.getByLabelText('Estado de Carta Gantt'), 'listo'));
    await act(() => user.selectOptions(screen.getByLabelText('Responsable de Carta Gantt'), equipo[0].id));
    expect(saved().items[0]).toMatchObject({ estado: 'listo', responsableId: equipo[0].id });
    expect(note()).toHaveTextContent('1 de 1 listos');

    await chooseFromMenu(user, 'Más acciones de Carta Gantt', 'Editar');
    const dialog = screen.getByRole('dialog', { name: 'Editar entregable' });
    fireEvent.change(within(dialog).getByLabelText('Vencimiento'), { target: { value: '2026-12-22' } });
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Guardar' })));
    expect(saved().items[0].vencimiento).toBe('2026-12-22');
    expect(within(rowOf('Carta Gantt')).getByText('22-12-2026')).toBeVisible();
  });

  it('asks before deleting, and does not delete if the person cancels', async () => {
    withItems({ items: [entregable('a', { nombre: 'Carta Gantt' }), entregable('b', { nombre: 'Oferta económica', sobre: 'economico' })] });
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Carta Gantt', 'Borrar');
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/¿Borrar el entregable «Carta Gantt»\?/)).toBeVisible();
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Cancelar' })));
    expect(saved().items).toHaveLength(2);

    await chooseFromMenu(user, 'Más acciones de Carta Gantt', 'Borrar');
    await act(() => user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar entregable' })));
    expect(saved().items.map((item) => item.nombre)).toEqual(['Oferta económica']);
  });
});

describe('EntregablesScreen: cifras y filtros', () => {
  const equipo = ejemplo().equipo;
  const items = [
    entregable('a', { nombre: 'Boleta', responsableId: equipo[0].id, vencimiento: '2026-12-10' }),
    entregable('b', { nombre: 'Declaración jurada', responsableId: equipo[1].id, estado: 'listo', vencimiento: '2026-12-10' }),
    entregable('c', { nombre: 'Carta Gantt', sobre: 'tecnico', estado: 'entregado' }),
    entregable('d', { nombre: 'Oferta económica', sobre: 'economico', responsableId: 'ya-no-esta', vencimiento: '2026-12-30' }),
  ];

  it('shows total, ready (ready and delivered) and late, and marks the late row', async () => {
    withTeam();
    withItems({ items });
    await open();
    const figures = screen.getByLabelText('Cifras de los entregables');
    expect(within(figures).getByText('Total').nextElementSibling).toHaveTextContent('4');
    expect(within(figures).getByText('Listos').nextElementSibling).toHaveTextContent('2 de 4');
    expect(within(figures).getByText('Vencidos').nextElementSibling).toHaveTextContent('1');
    expect(rowOf('Boleta')).toHaveClass('is-late');
    expect(rowOf('Declaración jurada')).not.toHaveClass('is-late');
    expect(within(rowOf('Boleta')).getByText('Venció hace 8 días')).toBeVisible();
    expect(note()).toHaveTextContent('2 de 4 listos, 1 vencido');
  });

  it('filters by person and by state, with a way back, and treats a person who left as nobody', async () => {
    withTeam();
    withItems({ items });
    const { user } = await open();
    const byPerson = screen.getByLabelText('Filtrar por responsable');
    const byState = screen.getByLabelText('Filtrar por estado');

    await act(() => user.selectOptions(byPerson, equipo[0].id));
    expect(screen.getByText('Boleta', { selector: '.gw-clamp' })).toBeVisible();
    expect(screen.queryByText('Declaración jurada')).toBeNull();

    await act(() => user.selectOptions(byPerson, 'Sin responsable'));
    expect(screen.getByText('Oferta económica', { selector: '.gw-clamp' })).toBeVisible();
    expect(screen.getByText('Carta Gantt', { selector: '.gw-clamp' })).toBeVisible();
    expect(screen.queryByText('Boleta', { selector: '.gw-clamp' })).toBeNull();

    await act(() => user.selectOptions(byState, 'Pendiente'));
    expect(screen.queryByText('Carta Gantt')).toBeNull();
    expect(screen.getByText('Oferta económica', { selector: '.gw-clamp' })).toBeVisible();

    await act(() => user.selectOptions(byState, 'Listo'));
    expect(screen.getByText('Ningún entregable cumple el filtro.')).toBeVisible();
    const clear = screen.getAllByRole('button', { name: 'Quitar filtros' });
    await act(() => user.click(clear[0]));
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(4);
  });

  it('points to Gestión when the team is empty', async () => {
    withItems({ items });
    await open();
    expect(screen.getAllByRole('link', { name: 'Gestión' }).some((link) => link.getAttribute('href') === paths.gestion(PROJECT_ID))).toBe(true);
    expect(screen.getByText(/Todavía no hay equipo para asignar responsables/)).toBeVisible();
  });
});

describe('EntregablesScreen: del entregable a la tarea', () => {
  const savedGestion = () => JSON.parse(localStorage.getItem(`gw:gestion:${PROJECT_ID}`) ?? 'null') as { tareas: { id: string; titulo: string; responsableId: string | null; fecha: string | null; sobre: string }[] };
  const item = entregable('a', { nombre: 'Carta Gantt', sobre: 'tecnico', responsableId: ejemplo().equipo[1]!.id, vencimiento: '2026-12-24', estado: 'en-preparacion' });

  it('creates a task in Gestión with the same name, responsable and expiry, and links to it', async () => {
    withTeam();
    withItems({ items: [item] });
    const { user } = await open();
    const before = savedGestion().tareas.length;

    await chooseFromMenu(user, 'Más acciones de Carta Gantt', 'Crear tarea en Gestión');

    const tareas = savedGestion().tareas;
    expect(tareas).toHaveLength(before + 1);
    expect(tareas.at(-1)).toMatchObject({ titulo: 'Carta Gantt', responsableId: item.responsableId, fecha: '2026-12-24', sobre: 'Técnico' });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Tarea creada en Gestión');
    expect('Tarea creada en Gestión'.length).toBeLessThanOrEqual(45);
    const link = within(status).getByRole('link', { name: 'Ver tarea' });
    expect(link).toHaveAttribute('href', paths.gestionTarea(PROJECT_ID, tareas.at(-1)!.id));
  });

  it('says «Ver tarea en Gestión» once the task exists, and does not create a second one', async () => {
    withTeam();
    withItems({ items: [item] });
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Carta Gantt', 'Crear tarea en Gestión');
    const count = savedGestion().tareas.length;

    const menu = await openMenu(user, 'Más acciones de Carta Gantt');
    expect(within(menu).queryByRole('menuitem', { name: 'Crear tarea en Gestión' })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'Ver tarea en Gestión' })).toHaveAttribute('href', expect.stringContaining('?tarea='));
    expect(savedGestion().tareas).toHaveLength(count);
  });

  it('works without a team too: the task has no responsable', async () => {
    withItems({ items: [entregable('b', { nombre: 'Oferta económica', responsableId: 'ya-no-esta', vencimiento: null })] });
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Oferta económica', 'Crear tarea en Gestión');
    expect(savedGestion().tareas).toEqual([expect.objectContaining({ titulo: 'Oferta económica', responsableId: null, fecha: null })]);
  });
});

describe('EntregablesScreen: textos largos', () => {
  it('keeps the long name and requisito in two lines at most, with the whole text in the tooltip', async () => {
    const nombre = 'Certificado de antecedentes laborales y previsionales de la empresa y de todas sus subcontratistas con vigencia al cierre';
    withItems({ items: [entregable('a', { nombre, requisito: 'Muy largo '.repeat(30).trim() })] });
    await open();
    const title = screen.getByText(nombre, { selector: '.gw-clamp' });
    expect(title).toHaveAttribute('title', nombre);
    expect(title).toHaveClass('gw-clamp--2');
  });
});
