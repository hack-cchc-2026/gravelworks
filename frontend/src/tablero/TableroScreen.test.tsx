import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { setCarteraStore } from '../cartera/store';
import { createLocalStorageGestionStore, setGestionStore } from '../gestion/store';
import type { GestionState } from '../gestion/types';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { ANA, gestionDePrueba } from './testData';

vi.setConfig({ testTimeout: 90_000 });

beforeEach(() => {
  localStorage.clear();
  setCarteraStore(null);
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  // Wednesday 16 December 2026: only the date is pretended, so `findBy*` and user-event keep working.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
  setCarteraStore(null);
});

const client = () =>
  fixtureClient({ listProjects: async () => [{ id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-10T15:00:00Z' }] });

const seed = (state: GestionState = gestionDePrueba()) => localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(state));
const saved = (): GestionState => JSON.parse(localStorage.getItem(`gw:gestion:${PROJECT_ID}`) ?? 'null') as GestionState;

async function open(path = paths.tablero()) {
  const view = renderApp(path, { client: client() });
  await screen.findByRole('heading', { level: 1, name: 'Tablero' });
  await screen.findByRole('group', { name: 'Vista del tablero' });
  return { ...view, user: userEvent.setup() };
}

describe('Tablero: por hacer', () => {
  it('is in the top bar and shows the four figures of the week', async () => {
    seed();
    await open();
    expect(screen.getByRole('link', { name: 'Tablero' })).toHaveAttribute('aria-current', 'page');
    const figures = within(screen.getByRole('list', { name: 'Resumen de tareas y fechas' }));
    expect(figures.getByText('Vencida').previousElementSibling).toHaveTextContent('1');
    expect(figures.getByText('Hoy').previousElementSibling).toHaveTextContent('1');
    expect(figures.getByText('Esta semana').previousElementSibling).toHaveTextContent('2');
    expect(figures.getByText('Cierre en 14 días').previousElementSibling).toHaveTextContent('1');
  });

  it('groups the tasks by date, each with a link to its task in Gestión', async () => {
    seed();
    await open();
    for (const name of ['Vencidas', 'Hoy', 'Esta semana', 'Más adelante', 'Sin fecha']) expect(screen.getByRole('heading', { level: 3, name: new RegExp(`^${name}`) })).toBeInTheDocument();
    const hoy = within(screen.getByRole('list', { name: 'Tareas: Hoy' }));
    expect(hoy.getByRole('link', { name: 'Programa de obra' })).toHaveAttribute('href', `/projects/${PROJECT_ID}/gestion?tarea=t-hoy`);
    expect(hoy.getByText(/Sede vecinal Pudahuel · Luis Soto/)).toBeInTheDocument();
    // Delivered tasks are not in the list until the state filter asks for them.
    expect(screen.queryByText('Boleta')).not.toBeInTheDocument();
  });

  it('ticking a task without a document asks for it, like Gestión, and saves nothing until it is given', async () => {
    seed();
    const { user } = await open();
    await user.click(screen.getByRole('checkbox', { name: /Marcar como entregada: Programa de obra/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Marcar como entregada' }));
    expect(saved().tareas.find((tarea) => tarea.id === 't-hoy')?.estado).toBe('pendiente');
    await user.click(dialog.getByRole('button', { name: 'Marcar entregada' }));
    expect(dialog.getByText('Escribe el documento o el enlace que entregaron.')).toBeInTheDocument();
    expect(saved().tareas.find((tarea) => tarea.id === 't-hoy')?.estado).toBe('pendiente');
    await user.type(dialog.getByLabelText('Documento o enlace entregado'), 'programa.pdf');
    await user.click(dialog.getByRole('button', { name: 'Marcar entregada' }));
    await waitFor(() => expect(saved().tareas.find((tarea) => tarea.id === 't-hoy')).toMatchObject({ estado: 'entregada', entregado: 'programa.pdf' }));
    expect(screen.getByRole('status')).toHaveTextContent('«Programa de obra» quedó entregada.');
    // «Deshacer» puts the task back where it was.
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(saved().tareas.find((tarea) => tarea.id === 't-hoy')?.estado).toBe('pendiente'));
  });

  it('a task that already has its document is ticked at once', async () => {
    seed(gestionDePrueba({ tareas: [{ ...gestionDePrueba().tareas[1], entregado: 'ya-estaba.pdf', estado: 'en-curso' }] }));
    const { user } = await open();
    await user.click(screen.getByRole('checkbox', { name: /Marcar como entregada: Programa de obra/ }));
    await waitFor(() => expect(saved().tareas[0].estado).toBe('entregada'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«Mías» uses the person chosen in «Yo soy» and remembers it', async () => {
    seed();
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Mías' }));
    expect(screen.getByText(/Elige tu nombre en «Yo soy»/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Yo soy'), ANA.nombre);
    expect(screen.queryByText(/Elige tu nombre en «Yo soy»/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Balance' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Programa de obra' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gw:cartera') ?? '{}').me).toBe(ANA.nombre);
    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByRole('link', { name: 'Programa de obra' })).toBeInTheDocument();
  });

  it('shows the delivered tasks when the state filter asks for them', async () => {
    seed();
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Estado'), 'todas');
    expect(within(screen.getByRole('list', { name: 'Tareas: Entregadas' })).getByRole('link', { name: 'Boleta' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Reabrir: Boleta/ })).toBeChecked();
  });

  it('adds a task with its project, title and date, to the store of Gestión', async () => {
    seed();
    const { user } = await open();
    const form = within(screen.getByRole('form', { name: 'Agregar tarea' }));
    await user.click(form.getByRole('button', { name: 'Agregar tarea' }));
    expect(form.getByText('Falta el título.')).toBeInTheDocument();
    await user.type(form.getByLabelText('Tarea'), 'Llamar a la mutual');
    fireEvent.change(form.getByLabelText('Fecha límite'), { target: { value: '2026-12-16' } });
    await user.click(form.getByRole('button', { name: 'Agregar tarea' }));
    await waitFor(() => expect(saved().tareas.at(-1)).toMatchObject({ titulo: 'Llamar a la mutual', fecha: '2026-12-16', estado: 'pendiente', responsableId: null }));
    expect(within(screen.getByRole('list', { name: 'Tareas: Hoy' })).getByRole('link', { name: 'Llamar a la mutual' })).toBeInTheDocument();
  });
});

describe('Tablero: calendario', () => {
  it('shows the month with the legend, each kind with its word, and opens the detail with a link', async () => {
    seed();
    const { user } = await open(`${paths.tablero()}?vista=calendario`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Diciembre de 2026' })).toBeInTheDocument();
    const legend = within(screen.getByRole('list', { name: 'Tipos de fecha' }));
    for (const kind of ['Cierre', 'Fecha clave', 'Entregable', 'Cotización', 'Tarea']) expect(legend.getByText(kind)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Cierre: Cierre de la licitación/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Cierre de la licitación' }));
    expect(dialog.getByText('Lunes 28 de diciembre')).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Abrir en Gestión' })).toHaveAttribute('href', `/projects/${PROJECT_ID}/gestion`);
  });

  it('moves between months and comes back with «Hoy»', async () => {
    seed();
    const { user } = await open(`${paths.tablero()}?vista=calendario`);
    await user.click(await screen.findByRole('button', { name: 'Mes siguiente' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Enero de 2027' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }));
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Noviembre de 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Diciembre de 2026' })).toBeInTheDocument();
  });

  it('downloads what is visible as an .ics file', async () => {
    seed();
    const created: Blob[] = [];
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = (blob: Blob | MediaSource) => (created.push(blob as Blob), 'blob:prueba');
    URL.revokeObjectURL = () => undefined;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const { user } = await open(`${paths.tablero()}?vista=calendario`);
      await user.click(await screen.findByRole('button', { name: 'Descargar .ics' }));
      expect(click).toHaveBeenCalledTimes(1);
      const text = await created[0].text();
      expect(text).toContain('BEGIN:VCALENDAR');
      expect(text).toContain('DTSTART;VALUE=DATE:20261228');
      expect(created[0].type).toContain('text/calendar');
    } finally {
      click.mockRestore();
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
    }
  });
});
