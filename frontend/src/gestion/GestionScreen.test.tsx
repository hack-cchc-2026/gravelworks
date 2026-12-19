import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { createLocalStorageCotizacionesStore, setCotizacionesStore } from '../cotizaciones/store';
import { createLocalStorageEntregablesStore, setEntregablesStore } from '../entregables/store';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { setPendientesStore } from '../pendientes/store';
import { pendientesClient } from '../pendientes/testData';
import { chooseFromMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { createLocalStorageGestionStore, setGestionStore } from './store';
import { ejemplo } from './testData';
import type { GestionState } from './types';

// The screen is big and role queries in jsdom are slow: on a loaded machine the default 15 s is not enough.
vi.setConfig({ testTimeout: 90_000 });

/** Only the date is pretended: real timers keep `findBy*` and user-event working. */
function pretendToday() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
}

beforeEach(() => {
  localStorage.clear();
  pretendToday();
  setPendientesStore(null);
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  // The cronograma also reads these two: start each test with them empty.
  setEntregablesStore(createLocalStorageEntregablesStore(localStorage));
  setCotizacionesStore(createLocalStorageCotizacionesStore(localStorage));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
  setEntregablesStore(null);
  setCotizacionesStore(null);
});

/** Starts with the sample tender already saved, as the simulated app shows it. */
function withExample(change: (state: GestionState) => GestionState = (state) => state) {
  localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(change(ejemplo())));
}

async function open(client = fixtureClient()) {
  const view = renderApp(paths.gestion(PROJECT_ID), { client });
  await screen.findByRole('heading', { level: 2, name: 'Fechas clave' });
  return { ...view, user: userEvent.setup() };
}

const headerActions = () => within(screen.getByTestId('project-actions'));
const note = () => screen.getByTestId('project-note');
const saved = (): GestionState => JSON.parse(localStorage.getItem(`gw:gestion:${PROJECT_ID}`) ?? 'null') as GestionState;
const rowOf = (title: string) => {
  const found = screen.getByText(title, { selector: '.gw-clamp' }).closest('li');
  if (!found) throw new Error(`no row ${title}`);
  return found;
};
const stateSelect = (title: string) => screen.getByRole('combobox', { name: `Estado de ${title}` }) as HTMLSelectElement;
const dateField = (name: string | RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const setDate = (name: string | RegExp, value: string) => fireEvent.change(dateField(name), { target: { value } });

describe('GestionScreen: encaje', () => {
  it('is a tab right after Hojas with no header of its own, a note and the actions in the project head', async () => {
    await open();
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Gestión', 'Entregables', 'Pendientes', 'Versiones', 'Cotizaciones']);
    expect(within(tabs).getByRole('link', { name: 'Gestión' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(note()).toHaveTextContent('Sin tareas');
    expect(headerActions().getByRole('button', { name: 'Crear tareas típicas' })).toBeInTheDocument();
    expect(headerActions().getByRole('button', { name: 'Nueva tarea' })).toBeInTheDocument();
  });

  it('opens from the tab', async () => {
    const { router } = renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    const stages = await screen.findByRole('group', { name: 'Etapas del proyecto' });
    await act(() => userEvent.setup().click(within(stages).getByRole('button', { name: 'Licitar' })));
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' });
    expect(router.state.location.pathname).toBe(paths.gestion(PROJECT_ID));
  });
});

describe('GestionScreen: fechas y equipo', () => {
  it('edits the key dates and the boleta, and keeps them in the browser under gw:gestion:<projectId>', async () => {
    await open();
    setDate('Cierre de la licitación', '2027-01-02');
    setDate('Cierre de consultas', '2026-12-23');
    setDate('Publicación de respuestas', '2026-12-26');
    setDate('Visita a terreno (opcional)', '2026-12-21');
    setDate('Fecha de emisión', '2026-12-20');
    fireEvent.change(screen.getByLabelText('Vigencia exigida (días después del cierre)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Duración de la boleta (días desde la emisión)'), { target: { value: '30' } });
    const monto = screen.getByLabelText('Monto de la boleta ($)');
    fireEvent.change(monto, { target: { value: '4.200.000' } });
    fireEvent.blur(monto);

    expect(saved().fechas).toEqual({
      cierre: '2027-01-02',
      consultas: '2026-12-23',
      respuestas: '2026-12-26',
      visita: '2026-12-21',
      boleta: { monto: 4_200_000, vigenciaExigida: 60, emision: '2026-12-20', duracion: 30 },
    });
    expect(screen.getByLabelText('Monto de la boleta ($)')).toHaveValue('4.200.000');
    // 20-12 + 30 days leaves 17 days after the cierre: short of 60.
    expect(screen.getByText(/Vence el 19-01-2027, 17 días después del cierre\. No alcanza: se exigen 60\./)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Alertas' })).getByText(/piden 60 días/)).toBeInTheDocument();
  });

  it('asks for a valid amount', async () => {
    await open();
    const monto = screen.getByLabelText('Monto de la boleta ($)');
    fireEvent.change(monto, { target: { value: 'mucho' } });
    fireEvent.blur(monto);
    expect(screen.getByText('Escribe solo el monto, por ejemplo 4.200.000.')).toBeInTheDocument();
    expect(monto).toHaveAttribute('aria-invalid', 'true');
  });

  it('adds people with an area of the list or one of their own, and marks who studies the tender', async () => {
    const { user } = await open();
    const team = within(screen.getByRole('region', { name: 'Equipo' }));

    await user.click(team.getByRole('button', { name: 'Agregar persona' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Nueva persona' }));
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));
    expect(dialog.getByText('Falta el nombre.')).toBeInTheDocument();
    expect(dialog.getByText('Falta el área.')).toBeInTheDocument();
    await user.type(dialog.getByLabelText('Nombre'), 'Responsable del estudio');
    await user.selectOptions(dialog.getByLabelText('Área'), 'Estudios');
    await user.click(dialog.getByRole('checkbox', { name: 'Es la persona responsable del estudio' }));
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));

    await user.click(team.getByRole('button', { name: 'Agregar persona' }));
    const second = within(screen.getByRole('dialog', { name: 'Nueva persona' }));
    await user.type(second.getByLabelText('Nombre'), 'Responsable de topografía');
    await user.selectOptions(second.getByLabelText('Área'), 'Otra área');
    await user.type(second.getByLabelText('Nombre del área'), 'Topografía');
    await user.type(second.getByLabelText('Contacto (opcional)'), 'topo@ejemplo.cl');
    await user.click(second.getByRole('checkbox', { name: 'Es la persona responsable del estudio' }));
    await user.click(second.getByRole('button', { name: 'Guardar' }));

    // Only one person studies the tender: the last one marked.
    const people = team.getAllByRole('listitem');
    expect(people).toHaveLength(2);
    expect(within(people[0]).queryByText('Responsable del estudio', { selector: '.gw-badge' })).not.toBeInTheDocument();
    expect(within(people[1]).getByText('Responsable del estudio', { selector: '.gw-badge' })).toBeInTheDocument();
    expect(people[1]).toHaveTextContent('Topografía · topo@ejemplo.cl');
    expect(saved().equipo.map((p) => [p.nombre, p.area, p.responsableEstudio])).toEqual([
      ['Responsable del estudio', 'Estudios', false],
      ['Responsable de topografía', 'Topografía', true],
    ]);
  });

  it('asks before removing a person, and their tasks stay without responsable', async () => {
    withExample();
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Responsable legal', 'Borrar');

    const dialog = within(screen.getByRole('alertdialog', { name: 'Borrar persona' }));
    expect(dialog.getByText('¿Borrar a Responsable legal del equipo? Su tarea queda sin responsable.')).toBeInTheDocument();
    expect(saved().equipo).toHaveLength(6);
    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(saved().equipo).toHaveLength(6);

    await chooseFromMenu(user, 'Más acciones de Responsable legal', 'Borrar');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar persona' }));
    expect(saved().equipo).toHaveLength(5);
    expect(within(rowOf('Declaraciones juradas')).getByText(/Sin responsable/)).toBeInTheDocument();
  });
});

describe('GestionScreen: tareas', () => {
  it('creates a task with all its data and shows it grouped by sobre', async () => {
    withExample();
    const { user } = await open();
    await user.click(headerActions().getByRole('button', { name: 'Nueva tarea' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Nueva tarea' }));

    await user.click(dialog.getByRole('button', { name: 'Guardar' }));
    expect(dialog.getByText('Falta el título.')).toBeInTheDocument();
    expect(dialog.getByText('Falta el área.')).toBeInTheDocument();

    fireEvent.change(dialog.getByLabelText('Título'), { target: { value: 'Certificado de vigencia' } });
    await user.selectOptions(dialog.getByLabelText('Sobre'), 'Técnico');
    await user.selectOptions(dialog.getByLabelText('Responsable'), 'Responsable legal');
    // The area follows the person.
    expect(dialog.getByLabelText('Área')).toHaveValue('Legal');
    fireEvent.change(dialog.getByLabelText('Fecha límite'), { target: { value: '2026-12-28' } });
    fireEvent.change(dialog.getByLabelText('Nota'), { target: { value: 'Con firma notarial.' } });
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));

    const row = within(rowOf('Certificado de vigencia'));
    expect(row.getByText(/Responsable legal · Legal/)).toBeInTheDocument();
    expect(row.getByText('28-12-2026, en 10 días')).toBeInTheDocument();
    expect(row.getByText('Con firma notarial.')).toBeInTheDocument();
    expect(stateSelect('Certificado de vigencia')).toHaveValue('pendiente');
    expect(screen.getByRole('list', { name: 'Tareas del sobre Técnico' })).toContainElement(rowOf('Certificado de vigencia'));
    expect(saved().tareas).toHaveLength(11);
  });

  it('edits a task', async () => {
    withExample();
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Flujo de caja', 'Editar');
    const dialog = within(screen.getByRole('dialog', { name: 'Editar tarea' }));
    expect(dialog.getByLabelText('Título')).toHaveValue('Flujo de caja');
    await user.clear(dialog.getByLabelText('Nota'));
    await user.type(dialog.getByLabelText('Nota'), 'Ya está el presupuesto.');
    await user.selectOptions(dialog.getByLabelText('Estado'), 'En curso');
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));
    expect(within(rowOf('Flujo de caja')).getByText('Ya está el presupuesto.')).toBeInTheDocument();
    expect(stateSelect('Flujo de caja')).toHaveValue('en-curso');
  });

  it('asks for the document or link when a task is delivered, and does not deliver without it', async () => {
    withExample();
    const { user } = await open();
    await user.selectOptions(stateSelect('Programa de obra'), 'Entregada');

    const dialog = within(screen.getByRole('dialog', { name: 'Marcar como entregada' }));
    await user.click(dialog.getByRole('button', { name: 'Marcar entregada' }));
    expect(dialog.getByText('Escribe el documento o el enlace que entregaron.')).toBeInTheDocument();
    expect(stateSelect('Programa de obra')).toHaveValue('en-curso');
    expect(saved().tareas.find((t) => t.titulo === 'Programa de obra')?.estado).toBe('en-curso');

    await user.type(dialog.getByLabelText('Documento o enlace entregado'), 'https://ejemplo.cl/programa.pdf');
    await user.click(dialog.getByRole('button', { name: 'Marcar entregada' }));
    expect(stateSelect('Programa de obra')).toHaveValue('entregada');
    const link = within(rowOf('Programa de obra')).getByRole('link', { name: 'https://ejemplo.cl/programa.pdf' });
    expect(link).toHaveAttribute('href', 'https://ejemplo.cl/programa.pdf');
  });

  it('cancelling the delivery leaves the task as it was', async () => {
    withExample();
    const { user } = await open();
    await user.selectOptions(stateSelect('Programa de obra'), 'Entregada');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stateSelect('Programa de obra')).toHaveValue('en-curso');
  });

  it('the form does not save «Entregada» without the document either', async () => {
    withExample();
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Flujo de caja', 'Editar');
    const dialog = within(screen.getByRole('dialog', { name: 'Editar tarea' }));
    await user.selectOptions(dialog.getByLabelText('Estado'), 'Entregada');
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));
    expect(dialog.getByText('Escribe el documento o el enlace que entregaron.')).toBeInTheDocument();
    await user.type(dialog.getByLabelText('Documento o enlace entregado'), 'flujo.xlsx');
    await user.click(dialog.getByRole('button', { name: 'Guardar' }));
    expect(within(rowOf('Flujo de caja')).getByText(/Entregado:/)).toHaveTextContent('Entregado: flujo.xlsx');
  });

  it('shows «Acusó recibo» apart from «Entregada»: one still waits for the document', async () => {
    withExample();
    await open();
    const acuso = rowOf('Balance y estado de resultados');
    const entregada = rowOf('Declaraciones juradas');
    expect(stateSelect('Balance y estado de resultados')).toHaveValue('acuso');
    expect(stateSelect('Declaraciones juradas')).toHaveValue('entregada');
    expect(stateSelect('Balance y estado de resultados')).not.toHaveClass('is-entregada');
    expect(acuso).toHaveClass('is-acuso');
    expect(entregada).toHaveClass('is-entregada');
    expect(within(acuso).getByText('Acusó recibo hace 3 días, falta la entrega.')).toBeInTheDocument();
    expect(within(acuso).queryByText(/Entregado:/)).not.toBeInTheDocument();
    expect(within(entregada).getByText(/Entregado: Declaraciones juradas firmadas.pdf/)).toBeInTheDocument();
    // What acknowledged receipt can still be requested; what was delivered cannot.
    expect(within(acuso).getByRole('button', { name: /Copiar solicitud/ })).toBeInTheDocument();
    expect(within(entregada).queryByRole('button', { name: /Copiar solicitud/ })).not.toBeInTheDocument();
  });

  it('asks before deleting a task', async () => {
    withExample();
    const { user } = await open();
    await chooseFromMenu(user, 'Más acciones de Flujo de caja', 'Borrar');
    const dialog = within(screen.getByRole('alertdialog', { name: 'Borrar tarea' }));
    expect(dialog.getByText('¿Borrar la tarea «Flujo de caja»? No se puede deshacer.')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));
    expect(saved().tareas).toHaveLength(10);

    await chooseFromMenu(user, 'Más acciones de Flujo de caja', 'Borrar');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar tarea' }));
    expect(screen.queryByText('Flujo de caja', { selector: '.gw-clamp' })).not.toBeInTheDocument();
    expect(saved().tareas).toHaveLength(9);
  });

  it('Escape closes a dialog without saving', async () => {
    const { user } = await open();
    await user.click(headerActions().getByRole('button', { name: 'Nueva tarea' }));
    await user.type(screen.getByLabelText('Título'), 'No la guardo');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(`gw:gestion:${PROJECT_ID}`)).toBeNull();
  });
});

describe('GestionScreen: plantilla', () => {
  it('shows the list before creating it, with dates counted backwards from the cierre', async () => {
    const { user } = await open();
    setDate('Cierre de la licitación', '2027-01-02');
    await user.click(headerActions().getByRole('button', { name: 'Crear tareas típicas' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Crear tareas típicas' }));
    const items = dialog.getAllByRole('listitem');
    expect(items).toHaveLength(10);
    expect(dateField('Fecha de Pedir la boleta de garantía al banco').value).toBe('2026-12-23');
    expect(dateField('Fecha de Tener la boleta de garantía').value).toBe('2026-12-30');
    expect(dateField('Fecha de Balance y estado de resultados').value).toBe('2026-12-26');
    expect(dateField('Fecha de Programa de obra').value).toBe('2026-12-28');
    expect(dateField('Fecha de Revisión final y armado de sobres').value).toBe('2027-01-01');
    // Nothing is created yet.
    expect(saved().tareas).toEqual([]);
    expect(dialog.getByRole('button', { name: 'Crear 10 tareas' })).toBeEnabled();
  });

  it('creates only the chosen ones, with the edited date, as proposals that the person accepts', async () => {
    const { user } = await open();
    setDate('Cierre de la licitación', '2027-01-02');
    await user.click(headerActions().getByRole('button', { name: 'Crear tareas típicas' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Crear tareas típicas' }));

    await user.click(dialog.getByRole('checkbox', { name: /Flujo de caja/ }));
    await user.click(dialog.getByRole('checkbox', { name: /Declaraciones juradas/ }));
    fireEvent.change(dateField('Fecha de Programa de obra'), { target: { value: '2026-12-29' } });
    await user.click(dialog.getByRole('button', { name: 'Crear 8 tareas' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saved().tareas).toHaveLength(8);
    expect(saved().tareas.find((t) => t.clave === 'programa')?.fecha).toBe('2026-12-29');
    expect(saved().tareas.some((t) => t.clave === 'flujo')).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('8 tareas creadas como propuesta. Revísalas y acéptalas.');
    expect(screen.getAllByText('Propuesta', { selector: '.gw-badge' })).toHaveLength(8);

    // Accept one by one, then the rest at once.
    await chooseFromMenu(user, 'Más acciones de Programa de obra', 'Aceptar');
    expect(within(rowOf('Programa de obra')).queryByText('Propuesta')).not.toBeInTheDocument();
    expect(screen.getAllByText('Propuesta', { selector: '.gw-badge' })).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Aceptar todas' }));
    expect(screen.queryByText('Propuesta', { selector: '.gw-badge' })).not.toBeInTheDocument();
    expect(saved().tareas.every((t) => !t.propuesta)).toBe(true);
  });

  it('marks what already exists and asks for the cierre when there is none', async () => {
    const { user } = await open();
    await user.click(headerActions().getByRole('button', { name: 'Crear tareas típicas' }));
    let dialog = within(screen.getByRole('dialog', { name: 'Crear tareas típicas' }));
    expect(dialog.getByText('Fija el cierre de la licitación para calcular las fechas hacia atrás.')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Crear tareas' })).toBeDisabled();

    // Fixing the cierre inside the dialog saves it and fills the list.
    fireEvent.change(dialog.getByLabelText('Cierre de la licitación'), { target: { value: '2027-01-02' } });
    expect(saved().fechas.cierre).toBe('2027-01-02');
    await user.click(dialog.getByRole('button', { name: 'Crear 10 tareas' }));

    await user.click(headerActions().getByRole('button', { name: 'Crear tareas típicas' }));
    dialog = within(screen.getByRole('dialog', { name: 'Crear tareas típicas' }));
    expect(dialog.getAllByText('Ya creada')).toHaveLength(10);
    expect(dialog.getByRole('button', { name: 'Crear tareas' })).toBeDisabled();
  });
});

describe('GestionScreen: alertas y resumen', () => {
  it('lists what is late, about to expire, the boleta and the receipt without progress', async () => {
    withExample();
    await open();
    const alertas = within(screen.getByRole('region', { name: 'Alertas' }));
    expect(alertas.getByText('Vencida ayer (17-12-2026): Cotizar subcontratos de instalaciones, a cargo de Responsable de adquisiciones.')).toBeInTheDocument();
    expect(alertas.getByText('Vence en 2 días (20-12-2026): Pedir la boleta de garantía al banco, a cargo de Responsable de contabilidad.')).toBeInTheDocument();
    expect(alertas.getByText('Responsable de contabilidad acusó recibo hace 3 días y no hay avance: Balance y estado de resultados.')).toBeInTheDocument();
  });

  it('puts the short summary in the head of the project', async () => {
    withExample();
    await open();
    // 1 late (the quotation); only the boleta request (+2 days) is inside the week, and the boleta is in 2 days.
    expect(note()).toHaveTextContent('1 vencida · 1 vence esta semana · boleta en 2 días');
  });

  it('warns when the boleta is not asked 10 days before the cierre', async () => {
    withExample((state) => ({ ...state, fechas: { ...state.fechas, cierre: '2026-12-25' } }));
    await open();
    expect(within(screen.getByRole('region', { name: 'Alertas' })).getByText(/Faltan 7 días para el cierre y la boleta de garantía sigue sin pedirse al banco/)).toBeInTheDocument();
  });

  it('collapses a long list of alerts', async () => {
    withExample((state) => ({ ...state, tareas: state.tareas.map((t) => (t.estado === 'entregada' ? t : { ...t, fecha: '2026-12-10' })) }));
    const { user } = await open();
    const alertas = within(screen.getByRole('region', { name: 'Alertas' }));
    expect(alertas.getAllByRole('listitem')).toHaveLength(5);
    await user.click(alertas.getByRole('button', { name: /Ver todas/ }));
    expect(alertas.getAllByRole('listitem').length).toBeGreaterThan(5);
    await user.click(alertas.getByRole('button', { name: 'Ver menos' }));
    expect(alertas.getAllByRole('listitem')).toHaveLength(5);
  });

  it('draws nothing when everything is in order', async () => {
    await open();
    expect(screen.queryByRole('region', { name: 'Alertas' })).not.toBeInTheDocument();
  });
});

describe('GestionScreen: solicitud', () => {
  it('copies the email text and moves a pending task to «Solicitada»', async () => {
    withExample();
    const { user } = await open();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    // A blocked task can be requested too, and keeps its state: only «Pendiente» moves to «Solicitada».
    await user.click(screen.getByRole('button', { name: 'Copiar solicitud de Flujo de caja' }));
    await screen.findByRole('status');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(stateSelect('Flujo de caja')).toHaveValue('bloqueada');
    await user.click(screen.getByRole('button', { name: 'Copiar solicitud de Tener la boleta de garantía' }));
    await screen.findByText(/La tarea pasó a Solicitada/);

    const text = String(writeText.mock.calls.at(-1)?.[0]);
    expect(text).toContain('Asunto: Tener la boleta de garantía para la licitación «Sede vecinal Pudahuel»');
    expect(text).toContain('Hola Responsable de contabilidad,');
    expect(text).toContain('Para el sobre: Administrativo');
    expect(text).toContain('Fecha límite: 30-12-2026 (en 12 días)');
    expect(text).toContain('envía el documento a Responsable del estudio.');
    expect(stateSelect('Tener la boleta de garantía')).toHaveValue('solicitada');
    expect(screen.getByRole('status')).toHaveTextContent('Solicitud copiada: pégala en un correo para Responsable de contabilidad. La tarea pasó a Solicitada.');
    expect(saved().tareas.find((t) => t.clave === 'boleta-tener')?.estado).toBe('solicitada');
  });

  it('does not change a task that is already further on', async () => {
    withExample();
    const { user } = await open();
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copiar solicitud de Balance y estado de resultados' }));
    await screen.findByRole('status');
    expect(stateSelect('Balance y estado de resultados')).toHaveValue('acuso');
    expect(screen.getByRole('status')).toHaveTextContent(/^Solicitud copiada: pégala en un correo para Responsable de contabilidad\.$/);
  });

  it('sends nothing: it only writes to the clipboard', async () => {
    withExample();
    const { user } = await open();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copiar solicitud de Tener la boleta de garantía' }));
    await screen.findByRole('status');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('if the browser refuses to copy, says so and leaves the task as it was', async () => {
    withExample();
    const { user } = await open();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copiar solicitud de Tener la boleta de garantía' }));
    expect(await screen.findByText('No se pudo copiar la solicitud.')).toBeInTheDocument();
    expect(stateSelect('Tener la boleta de garantía')).toHaveValue('pendiente');
  });
});

describe('GestionScreen: vistas', () => {
  it('filters the list by area and by responsable', async () => {
    withExample();
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Filtrar por área'), 'Oficina técnica');
    expect(screen.getByText('Programa de obra', { selector: '.gw-clamp' })).toBeInTheDocument();
    expect(screen.queryByText('Flujo de caja', { selector: '.gw-clamp' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filtrar por área'), 'Todas las áreas');
    await user.selectOptions(screen.getByLabelText('Filtrar por responsable'), 'Responsable de contabilidad');
    expect(screen.getAllByRole('listitem').filter((li) => li.matches('.gw-gest__row'))).toHaveLength(4);
    expect(screen.queryByText('Programa de obra', { selector: '.gw-clamp' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filtrar por área'), 'Legal');
    expect(screen.getByText('Ninguna tarea cumple el filtro.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(screen.getByText('Programa de obra', { selector: '.gw-clamp' })).toBeInTheDocument();
  });

  it('groups the list by sobre', async () => {
    withExample();
    await open();
    const groups = within(screen.getByRole('region', { name: 'Tareas' })).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(groups).toEqual(['Administrativo 4 tareas', 'Técnico 3 tareas', 'Económico 3 tareas']);
  });

  it('by person: how many tasks each has and which ones are late', async () => {
    withExample();
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Por persona' }));
    expect(screen.getByRole('button', { name: 'Por persona' })).toHaveAttribute('aria-pressed', 'true');

    const cards = within(screen.getByRole('list', { name: 'Tareas por persona' }));
    const conta = cards.getByRole('heading', { name: 'Responsable de contabilidad' }).closest('li') as HTMLElement;
    expect(within(conta).getByText('4 tareas')).toBeInTheDocument();
    expect(within(conta).getByText('0 entregadas', { exact: false })).toBeInTheDocument();
    expect(within(conta).getByText('1 vence pronto')).toBeInTheDocument();
    expect(within(conta).getByText('Acusó recibo', { selector: '.gw-badge' })).toHaveClass('gw-badge--warning');
    const compras = cards.getByRole('heading', { name: 'Responsable de adquisiciones' }).closest('li') as HTMLElement;
    expect(within(compras).getByText('1 vencida')).toBeInTheDocument();
    const legal = cards.getByRole('heading', { name: 'Responsable legal' }).closest('li') as HTMLElement;
    expect(within(legal).getByText('No le queda nada por entregar.')).toBeInTheDocument();
    expect(within(legal).getByText('1 entregada', { exact: false })).toBeInTheDocument();
    expect(within(cards.getByRole('heading', { name: 'Responsable del estudio' }).closest('li') as HTMLElement).getByText('Responsable del estudio', { selector: '.gw-badge' })).toBeInTheDocument();
  });

  it('cronograma: one drawing with a button per item, a summary and the cierre', async () => {
    withExample();
    await open();

    const section = within(screen.getByRole('region', { name: 'Cronograma' }));
    expect(section.getByRole('img', { name: /^Cronograma del 17 dic al 5 ene: 15 elementos .*El cierre de la licitación es el 2 ene\.$/ })).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Tarea: Cotizar subcontratos de instalaciones, Vencido: venció ayer, 17-12-2026' })).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Tarea: Declaraciones juradas, Entregado, 28-12-2026' })).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Fecha clave: Cierre de la licitación, En curso: en 15 días, 02-01-2027' })).toBeInTheDocument();
    expect(section.getAllByRole('button').filter((button) => button.className === 'gw-crono__hit')).toHaveLength(15);
    expect(within(section.getByRole('list', { name: 'Estados' })).getAllByRole('listitem').length).toBeGreaterThanOrEqual(5);
  });

  it('cronograma: a click on a task takes you to its row in the list', async () => {
    withExample();
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Por persona' }));
    await user.click(screen.getByRole('button', { name: 'Tarea: Programa de obra, En curso: vence en 10 días, 28-12-2026' }));
    const row = rowOf('Programa de obra');
    expect(row).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('cronograma: the list view has every item, with the ones without date at the end', async () => {
    withExample((state) => ({ ...state, tareas: state.tareas.map((t, i) => (i === 0 ? { ...t, fecha: null } : t)) }));
    const { user } = await open();
    const section = within(screen.getByRole('region', { name: 'Cronograma' }));
    expect(section.getByText(/1 elemento no tiene fecha/)).toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Ver como lista' }));
    const rows = within(screen.getByRole('region', { name: 'Cronograma como lista' })).getAllByRole('row');
    // The header and one row per item.
    expect(rows).toHaveLength(15 + 1);
    expect(within(rows[rows.length - 1]).getByText('Sin fecha')).toBeInTheDocument();
    expect(within(rows[rows.length - 1]).getByRole('button', { name: /Pedir la boleta de garantía al banco/ })).toBeInTheDocument();
  });

  it('cronograma: filters by person', async () => {
    withExample();
    const { user } = await open();
    const section = within(screen.getByRole('region', { name: 'Cronograma' }));
    await user.selectOptions(section.getByLabelText('Persona'), 'Responsable legal');
    // Her task and the five key dates stay.
    expect(section.getByRole('img', { name: /^Cronograma del .*: 6 elementos/ })).toBeInTheDocument();
  });

  it('cronograma: with nothing loaded it says what to load and links the other tabs', async () => {
    await open();
    const section = within(screen.getByRole('region', { name: 'Cronograma' }));
    expect(section.getByRole('heading', { level: 3, name: 'Todavía no hay nada que dibujar' })).toBeInTheDocument();
    expect(section.getByRole('link', { name: 'Ir a Entregables' })).toHaveAttribute('href', paths.entregables(PROJECT_ID));
    expect(section.getByRole('link', { name: 'Ir a Cotizaciones' })).toHaveAttribute('href', paths.cotizaciones(PROJECT_ID));
  });

  it('the empty project offers the typical tasks', async () => {
    const { user } = await open();
    expect(screen.getByRole('heading', { level: 3, name: 'Todavía no hay tareas' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Vista de las tareas' })).not.toBeInTheDocument();
    const inCard = screen.getAllByRole('button', { name: 'Crear tareas típicas' }).filter((button) => !screen.getByTestId('project-actions').contains(button));
    expect(inCard).toHaveLength(1);
    await user.click(inCard[0]);
    expect(screen.getByRole('dialog', { name: 'Crear tareas típicas' })).toBeInTheDocument();
  });
});

describe('GestionScreen: conexión con lo demás', () => {
  it('summarizes the open queries of Pendientes, read only, with a link to that tab', async () => {
    await open(pendientesClient());
    const section = within(screen.getByRole('region', { name: 'Lo que viene de otras pestañas' }));
    expect(await section.findByText('5 consultas abiertas para el plazo de consultas.')).toBeInTheDocument();
    expect(section.getByRole('link', { name: 'Ver pendientes' })).toHaveAttribute('href', paths.pendientes(PROJECT_ID));
  });
});

describe('GestionScreen: textos', () => {
  it('has no «…», no «Pronto», and every button has three words or fewer', async () => {
    withExample();
    const { user } = await open();
    await user.click(headerActions().getByRole('button', { name: 'Crear tareas típicas' }));
    const plantilla = document.body.textContent ?? '';
    await user.keyboard('{Escape}');
    await user.click(headerActions().getByRole('button', { name: 'Nueva tarea' }));
    const form = document.body.textContent ?? '';
    await user.keyboard('{Escape}');

    const everything = [document.body.textContent ?? '', plantilla, form].join('\n');
    expect(everything).not.toMatch(/…|\.\.\.|Pronto\b/);

    for (const button of screen.getAllByRole('button')) {
      const visible = (button.textContent ?? '').trim();
      if (visible === '') continue; // icon buttons are named by aria-label
      expect(visible.split(/\s+/).length, visible).toBeLessThanOrEqual(3);
    }
    for (const view of ['Lista', 'Por persona']) expect(screen.getByRole('button', { name: view })).toBeInTheDocument();
  });

  it('wraps a long task title in two lines at most and keeps the whole text in the tooltip', async () => {
    const titulo = 'Certificados de experiencia de obras similares de los últimos diez años con visto bueno de cada mandante y legalizados ante notario';
    withExample((state) => ({ ...state, tareas: [{ ...state.tareas[0]!, titulo }, ...state.tareas.slice(1)] }));
    await open();
    const title = screen.getByText(titulo, { selector: '.gw-clamp' });
    expect(title).toHaveAttribute('title', titulo);
    expect(title).toHaveClass('gw-clamp--2');
  });

  it('brings into view the task that the address points to (?tarea=)', async () => {
    withExample();
    const id = ejemplo().tareas[2]!.id;
    renderApp(`${paths.gestion(PROJECT_ID)}?tarea=${id}`, { client: fixtureClient() });
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' });
    await waitFor(() => expect(document.querySelector(`[data-tarea-id="${id}"]`)).toHaveClass('is-destacada'));
    expect(document.querySelectorAll('.is-destacada')).toHaveLength(1);
  });

  it('writes the dates the Chilean way: dd-mm-aaaa', async () => {
    withExample();
    await open();
    const text = document.body.textContent ?? '';
    expect(text).toMatch(/\b\d{2}-\d{2}-\d{4}\b/);
    expect(text).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
  });
});
