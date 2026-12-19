import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { addDays, todayDay } from '../resumen/days';
import { createLocalStorageCotizacionesStore, setCotizacionesStore } from '../cotizaciones/store';
import { createLocalStorageEntregablesStore, setEntregablesStore } from '../entregables/store';
import { setGestionBridge, type GestionWriter } from '../resumen/sources/gestion';
import { renderApp } from '../test/utils';
import { setCarteraStore } from './store';

const HALL = MOCK_SEED.projectId;
const BUILDING = MOCK_SEED.buildingProjectId;
const TODAY = todayDay();

beforeEach(() => {
  localStorage.clear();
  setCarteraStore(null);
  setGestionBridge({ read: () => null, writer: null });
  // Without the example quotes of the sample projects: every alert in these tests is one the test saved.
  setCotizacionesStore(createLocalStorageCotizacionesStore());
  // Same for the example deliverables (two of them are overdue).
  setEntregablesStore(createLocalStorageEntregablesStore());
});

afterEach(() => {
  setGestionBridge(null);
  setCotizacionesStore(null);
  setEntregablesStore(null);
});

const save = (key: string, projectId: string, value: unknown) => localStorage.setItem(`${key}:${projectId}`, JSON.stringify(value));

const tarea = (id: string, responsableId: string | null, fecha: string | null, estado = 'pendiente') => ({ id, titulo: `Tarea ${id}`, area: 'Estudios', responsableId, fecha, estado, entregado: '' });
const gestion = (equipo: { id: string; nombre: string }[], tareas: ReturnType<typeof tarea>[], cierre: string | null = null) => ({
  fechas: { cierre, consultas: null, respuestas: null, visita: null, boleta: { monto: null, vigenciaExigida: null, emision: null, duracion: null } },
  equipo: equipo.map((persona) => ({ ...persona, area: 'Estudios', contacto: '', responsableEstudio: false })),
  tareas,
});

const list = () => screen.findByRole('list', { name: 'Proyectos' }, { timeout: 5000 });
const rowOf = async (name: string) => {
  const item = (await within(await list()).findByRole('link', { name })).closest('li');
  if (!item) throw new Error('no row');
  return item;
};

describe('list of projects', () => {
  it('shows a second line with the state and no bars while nothing was counted', async () => {
    renderApp(paths.projects());
    const row = await rowOf('Sede vecinal Pudahuel');
    expect(within(row).getByText('En estudio')).toBeInTheDocument();
    expect(within(row).queryByRole('img', { name: /Avance/ })).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent(/\b0 %|sin dato|pronto/i);
    // With no team, the views of the page are only Mis proyectos and Proyectos públicos.
    expect(within(screen.getByRole('navigation', { name: 'Vistas de proyectos' })).queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
  });

  it('keeps the name as the name of the link, and the rest as its description', async () => {
    renderApp(paths.projects());
    const link = await within(await list()).findByRole('link', { name: 'Edificio Las Araucarias' });
    expect(link).toHaveAccessibleDescription(/En estudio/);
  });

  it('shows the bars of the stages that have figures, with the percentages in the label, the sheets and the next date', async () => {
    save('gw:resumen', HALL, { sheets: 4, medir: { done: 3, total: 4 }, presupuestar: { done: 1, total: 4 }, sinPrecio: 3, revisionNueva: 0 });
    save('gw:gestion', HALL, gestion([{ id: 'a', nombre: 'Ana Rojas' }], [tarea('1', 'a', null, 'entregada'), tarea('2', 'a', null)], addDays(TODAY, 5)));
    renderApp(paths.projects());
    const row = await rowOf('Sede vecinal Pudahuel');
    expect(within(row).getByRole('img', { name: 'Avance: Medir 75 %, Presupuestar 25 %, Licitar 50 %' })).toBeInTheDocument();
    expect(row).toHaveTextContent('4 hojas');
    expect(row).toHaveTextContent('Cierre');
    // The other project has nothing counted: no bar, no zero.
    expect(within(await rowOf('Edificio Las Araucarias')).queryByRole('img', { name: /Avance/ })).not.toBeInTheDocument();
  });

  it('leaves out the stages without figures: only Licitar from Gestión', async () => {
    save('gw:gestion', HALL, gestion([], [tarea('1', null, null, 'entregada'), tarea('2', null, null), tarea('3', null, null), tarea('4', null, null)]));
    renderApp(paths.projects());
    expect(within(await rowOf('Sede vecinal Pudahuel')).getByRole('img', { name: 'Avance: Licitar 25 %' })).toBeInTheDocument();
  });

  it('adds up the portfolio: projects in study, closes in 7 days and the open alerts of every project', async () => {
    save('gw:gestion', HALL, gestion([{ id: 'a', nombre: 'Ana Rojas' }], [tarea('1', 'a', addDays(TODAY, -3)), tarea('2', 'a', addDays(TODAY, -1))], addDays(TODAY, 4)));
    save('gw:gestion', BUILDING, gestion([{ id: 'b', nombre: 'Luis Soto' }], [tarea('3', 'b', addDays(TODAY, -1))], addDays(TODAY, 30)));
    save('gw:resumen', BUILDING, { sheets: 2, medir: { done: 1, total: 2 }, presupuestar: null, sinPrecio: 5, revisionNueva: 1 });
    localStorage.setItem('gw:cartera', JSON.stringify({ projects: { [BUILDING]: { estado: 'enviada' } }, me: null }));
    renderApp(paths.projects());
    await list();
    const figures = screen.getByRole('list', { name: 'Cifras de la cartera' });
    const value = (label: string) => within(within(figures).getByRole('button', { name: new RegExp(label) })).getByText(/^\d+$/).textContent;
    expect(value('En estudio')).toBe('1');
    expect(value('Cierres en 7 días')).toBe('1');
    // HALL: 2 late tasks. BUILDING: 1 late task, 5 partidas without price and 1 sheet with a new revision.
    expect(value('Alertas abiertas')).toBe('9');
  });

  it('filters the list from a figure and from the bar', async () => {
    const user = userEvent.setup();
    save('gw:gestion', HALL, gestion([], [tarea('1', null, addDays(TODAY, -1))], addDays(TODAY, 2)));
    renderApp(paths.projects());
    await list();
    await user.click(screen.getByRole('button', { name: /Alertas abiertas/ }));
    expect(screen.getByRole('button', { name: /Alertas abiertas/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(await list()).getAllByRole('link')).toHaveLength(1);
    expect(within(await list()).getByRole('link', { name: 'Sede vecinal Pudahuel' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Alertas abiertas/ }));
    expect(within(await list()).getAllByRole('link')).toHaveLength(2);
  });

  it('edits the state and the person in charge from the menu of the row, and saves them in gw:cartera', async () => {
    const user = userEvent.setup();
    renderApp(paths.projects());
    const row = await rowOf('Sede vecinal Pudahuel');
    await user.click(within(row).getByRole('button', { name: 'Estado y responsable de Sede vecinal Pudahuel' }));
    await user.selectOptions(within(row).getByLabelText('Estado'), 'adjudicada');
    const who = within(row).getByLabelText('Responsable');
    await user.type(who, 'Ana Rojas{Enter}');

    await waitFor(() => expect(row).toHaveTextContent('Adjudicada'));
    expect(row).toHaveTextContent('Ana Rojas');
    expect(JSON.parse(localStorage.getItem('gw:cartera') ?? '{}').projects[HALL]).toEqual({ estado: 'adjudicada', responsable: 'Ana Rojas' });
  });

  it('filters by state and by person in charge', async () => {
    const user = userEvent.setup();
    localStorage.setItem('gw:cartera', JSON.stringify({ projects: { [HALL]: { estado: 'enviada', responsable: 'Ana Rojas' }, [BUILDING]: { estado: 'estudio', responsable: 'Luis Soto' } }, me: null }));
    renderApp(paths.projects());
    await list();
    await user.selectOptions(screen.getByLabelText('Estado'), 'enviada');
    expect(within(await list()).getAllByRole('link').map((link) => link.textContent)).toEqual([expect.stringContaining('Sede vecinal Pudahuel')]);

    await user.selectOptions(screen.getByLabelText('Estado'), '');
    await user.selectOptions(screen.getByLabelText('Responsable'), 'Luis Soto');
    expect(within(await list()).getAllByRole('link').map((link) => link.textContent)).toEqual([expect.stringContaining('Edificio Las Araucarias')]);

    await user.selectOptions(screen.getByLabelText('Estado'), 'perdida');
    expect(await screen.findByRole('heading', { name: 'Ningún proyecto coincide' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(within(await list()).getAllByRole('link')).toHaveLength(2);
  });

  it('shows the Equipo tab only when some project has people or tasks', async () => {
    const first = renderApp(paths.projects());
    await list();
    expect(screen.queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
    first.unmount();

    save('gw:gestion', HALL, gestion([{ id: 'a', nombre: 'Ana Rojas' }], []));
    renderApp(paths.projects());
    await list();
    expect(screen.getByRole('link', { name: 'Equipo' })).toHaveAttribute('href', paths.equipo());
  });
});

describe('team view', () => {
  const seedTeam = () => {
    save('gw:gestion', HALL, gestion([{ id: 'a', nombre: 'Ana Rojas' }, { id: 'b', nombre: 'Luis Soto' }], [tarea('1', 'a', addDays(TODAY, -2)), tarea('2', 'a', addDays(TODAY, 3), 'acuso'), tarea('3', 'b', addDays(TODAY, 1)), tarea('4', null, null)]));
    save('gw:gestion', BUILDING, gestion([{ id: 'z', nombre: 'ana rojas' }], [tarea('5', 'z', addDays(TODAY, -5)), tarea('6', 'z', null, 'entregada')]));
  };

  // The name shown is the one of the first project that has the person: «Ana Rojas» and «ana rojas» are one.
  const person = (name: string) => screen.findByRole('region', { name: name === 'Ana Rojas' ? /^ana rojas$/i : name }, { timeout: 5000 });

  it('groups the tasks of every project by person, with how many are late', async () => {
    seedTeam();
    renderApp(paths.equipo());
    const ana = await person('Ana Rojas');
    expect(ana).toHaveTextContent('3 tareas abiertas');
    expect(ana).toHaveTextContent('2 vencidas');
    expect(ana).toHaveTextContent('1 entregada');
    expect(within(ana).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Tarea 5'),
      expect.stringContaining('Tarea 1'),
      expect.stringContaining('Tarea 2'),
    ]);
    expect(within(await person('Luis Soto')).getByText('Tarea 3')).toBeInTheDocument();
    expect(within(await person('Sin responsable')).getByText('Tarea 4')).toBeInTheDocument();
    // The title of the list stays and Equipo is the tab in use.
    expect(screen.getByRole('link', { name: 'Equipo' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps only my tasks, and remembers who I am in the browser', async () => {
    const user = userEvent.setup();
    seedTeam();
    renderApp(paths.equipo());
    await person('Ana Rojas');
    expect(screen.getByRole('button', { name: 'Mis tareas' })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Yo soy'), 'Luis Soto');
    await user.click(screen.getByRole('button', { name: 'Mis tareas' }));
    expect(await screen.findByRole('region', { name: 'Luis Soto' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /ana rojas/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sin responsable' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gw:cartera') ?? '{}').me).toBe('Luis Soto');

    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(await person('Ana Rojas')).toBeInTheDocument();
  });

  it('hides the quick actions while Gestión is not in the app', async () => {
    seedTeam();
    renderApp(paths.equipo());
    await person('Ana Rojas');
    expect(screen.queryByRole('button', { name: 'Marcar entregada' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Reasignar/)).not.toBeInTheDocument();
  });

  it('says there is no team when nothing was saved', async () => {
    renderApp(paths.equipo());
    expect(await screen.findByRole('heading', { name: 'Todavía no hay equipo' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
  });

  describe('with Gestión in the app', () => {
    function writer(): GestionWriter & { deliver: ReturnType<typeof vi.fn>; reassign: ReturnType<typeof vi.fn> } {
      const change = (projectId: string, apply: (task: Record<string, unknown>) => void, taskId: string) => {
        const state = JSON.parse(localStorage.getItem(`gw:gestion:${projectId}`) ?? '{}');
        const task = state.tareas.find((item: { id: string }) => item.id === taskId);
        apply(task);
        localStorage.setItem(`gw:gestion:${projectId}`, JSON.stringify(state));
        return true;
      };
      return {
        deliver: vi.fn((projectId: string, taskId: string, delivered: string) => change(projectId, (task) => Object.assign(task, { estado: 'entregada', entregado: delivered }), taskId)),
        reassign: vi.fn((projectId: string, taskId: string, personId: string | null) => change(projectId, (task) => Object.assign(task, { responsableId: personId }), taskId)),
      };
    }

    it('marks a task as delivered only with the document, and the person has one open task less', async () => {
      const user = userEvent.setup();
      seedTeam();
      const fake = writer();
      setGestionBridge({ read: () => null, writer: fake });
      renderApp(paths.equipo());
      const luis = await person('Luis Soto');
      await user.click(within(luis).getByRole('button', { name: 'Marcar entregada' }));
      await user.click(within(luis).getByRole('button', { name: 'Guardar' }));
      expect(within(luis).getByRole('alert')).toHaveTextContent('Escribe el documento o el enlace que entregaron.');
      expect(fake.deliver).not.toHaveBeenCalled();

      await user.type(within(luis).getByLabelText('Documento o enlace entregado'), 'oferta.pdf');
      await user.click(within(luis).getByRole('button', { name: 'Guardar' }));
      expect(fake.deliver).toHaveBeenCalledWith(HALL, '3', 'oferta.pdf');
      await waitFor(() => expect(within(luis).getByText('No tiene tareas abiertas.')).toBeInTheDocument());
      expect(luis).toHaveTextContent('1 entregada');
    });

    it('reassigns a task to another person of its project', async () => {
      const user = userEvent.setup();
      seedTeam();
      const fake = writer();
      setGestionBridge({ read: () => null, writer: fake });
      renderApp(paths.equipo());
      const luis = await person('Luis Soto');
      await user.selectOptions(within(luis).getByLabelText('Reasignar Tarea 3'), 'a');
      expect(fake.reassign).toHaveBeenCalledWith(HALL, '3', 'a');
      await waitFor(() => expect(within(luis).getByText('No tiene tareas abiertas.')).toBeInTheDocument());
      expect(within(await person('Ana Rojas')).getByText('Tarea 3')).toBeInTheDocument();
    });

    it('does not offer to acknowledge receipt: only to deliver and to reassign', async () => {
      seedTeam();
      setGestionBridge({ read: () => null, writer: writer() });
      renderApp(paths.equipo());
      await person('Ana Rojas');
      expect(screen.queryByRole('button', { name: /acus/i })).not.toBeInTheDocument();
    });
  });
});
