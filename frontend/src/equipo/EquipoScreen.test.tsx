import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { addInvitee, addRequest } from '../cotizaciones/model';
import { getCotizacionesStore } from '../cotizaciones/store';
import { invitee, sampleRequest } from '../cotizaciones/testData';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { createLocalStorageGestionStore, readState, setGestionStore } from '../gestion/store';
import { chooseFromMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { HOY, conTareas, persona, tarea } from '../gestion/testData';
import { createLocalStorageEquipoStore, readEquipo, setEquipoStore } from './store';
import { contratista, dir } from './datosPrueba';
import type { EquipoState } from './types';

vi.setConfig({ testTimeout: 90_000 });

const client = () => fixtureClient({ listProjects: async () => [{ id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-18T15:00:00Z' }] });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  setEquipoStore(createLocalStorageEquipoStore(localStorage, null));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
  setEquipoStore(null);
});

/** Saves a project with a team and tasks, and a directory. */
function seed(options: { directorio?: EquipoState['personas']; yoId?: string | null } = {}) {
  const gestion = conTareas(
    [
      tarea('t1', { titulo: 'Pedir la boleta', responsableId: 'a1', fecha: '2026-12-15', estado: 'en-curso' }),
      tarea('t2', { titulo: 'Programa de obra', responsableId: 'a1', fecha: HOY }),
      tarea('t3', { titulo: 'Planos de detalle', responsableId: 'd1', fecha: '2026-12-10' }),
      tarea('t4', { titulo: 'Entregada', responsableId: 'a1', fecha: '2026-12-01', estado: 'entregada', entregado: 'x.pdf' }),
    ],
    { equipo: [persona('a1', 'Ana Pérez', 'Legal', { contacto: 'ana@example.com' }), persona('d1', 'Dibujante proyectista', 'Oficina técnica')] },
  );
  localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(gestion));
  const personas = options.directorio ?? [];
  localStorage.setItem('gw:equipo', JSON.stringify({ personas, yoId: options.yoId ?? null, avisos: {} }));
}

async function open(path = paths.directorio()) {
  const view = renderApp(path, { client: client() });
  return { ...view, user: userEvent.setup() };
}

const savedEquipo = () => readEquipo(localStorage.getItem('gw:equipo'))!;
const card = (name: string) => screen.getByRole('listitem', { name });

describe('EquipoScreen', () => {
  it('links the team of a project to the directory, with the load across projects, and keeps the project data', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez', { correo: 'ana@example.com' })] });
    await open();
    await screen.findByRole('heading', { level: 1, name: 'Equipo de la empresa' });

    const ana = await screen.findByRole('listitem', { name: 'Ana Pérez' });
    await waitFor(() => expect(within(ana).getByLabelText('Carga de Ana Pérez')).toHaveTextContent('2 tareas abiertas'));
    expect(within(ana).getByLabelText('Carga de Ana Pérez')).toHaveTextContent('1 vencida');
    expect(within(ana).getByLabelText('Carga de Ana Pérez')).toHaveTextContent('1 vence esta semana');
    // The person who was only in the project is now in the directory.
    expect(await screen.findByRole('listitem', { name: 'Dibujante proyectista' })).toBeInTheDocument();

    const project = readState(localStorage.getItem(`gw:gestion:${PROJECT_ID}`))!;
    expect(project.equipo.map((item) => item.nombre)).toEqual(['Ana Pérez', 'Dibujante proyectista']);
    expect(project.equipo.every((item) => item.directorioId !== undefined)).toBe(true);
    expect(project.equipo[0]).toMatchObject({ id: 'a1', contacto: 'ana@example.com', directorioId: 'd-ana' });
    expect(project.tareas).toHaveLength(4);
    expect(savedEquipo().personas.map((item) => item.nombre)).toEqual(['Ana Pérez', 'Dibujante proyectista']);
  });

  it('filters contractors and warns when one has open tasks after the end of the contract', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez'), contratista('d-dib', 'Dibujante proyectista', '2026-12-05', { especialidad: 'Planos', contrato: 'por-hora', tarifa: 12000, tarifaUnidad: 'CLP por hora' })] });
    const { user } = await open();
    await screen.findByRole('listitem', { name: 'Ana Pérez' });

    const alerta = await screen.findByRole('region', { name: 'Alertas de contratos' });
    expect(alerta).toHaveTextContent('Dibujante proyectista terminó su contrato el 05-12-2026 y tiene 1 tarea abierta.');

    await user.click(screen.getByRole('button', { name: /Contratistas/ }));
    expect(screen.queryByRole('listitem', { name: 'Ana Pérez' })).not.toBeInTheDocument();
    const dibujante = screen.getByRole('listitem', { name: 'Dibujante proyectista' });
    const contract = within(dibujante).getByLabelText('Contrato de Dibujante proyectista');
    expect(contract).toHaveTextContent('Por hora · $12.000 por hora');
    expect(contract).toHaveTextContent('Terminado');

    await user.click(screen.getByRole('button', { name: /Planta/ }));
    expect(screen.getByRole('listitem', { name: 'Ana Pérez' })).toBeInTheDocument();
    expect(screen.queryByRole('listitem', { name: 'Dibujante proyectista' })).not.toBeInTheDocument();
  });

  it('prepares the notice of one person: mailto, copy and the record of the last notice', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez', { correo: 'ana@example.com' })] });
    const { user } = await open();
    const ana = await screen.findByRole('listitem', { name: 'Ana Pérez' });
    expect(within(ana).getByText('Sin avisar')).toBeInTheDocument();
    await waitFor(() => expect(within(ana).getByRole('button', { name: 'Avisar a Ana Pérez' })).toBeEnabled());

    await user.click(within(ana).getByRole('button', { name: 'Avisar a Ana Pérez' }));
    const dialog = await screen.findByRole('dialog', { name: 'Avisar a Ana Pérez' });
    const mail = within(dialog).getByRole('link', { name: 'Enviar por correo' });
    const href = mail.getAttribute('href') ?? '';
    expect(href.startsWith('mailto:ana@example.com?subject=Tus%20tareas%20pendientes')).toBe(true);
    expect(decodeURIComponent(href)).toContain('Pedir la boleta · Sede vecinal Pudahuel · 15-12-2026 (hace 3 días) · En curso');
    expect(within(dialog).getByText(/Hola Ana Pérez,/)).toBeInTheDocument();

    // «Copiar» saves the notice. The clipboard is the browser's: here it is a stub.
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(within(dialog).getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain('*Vencidas (1)*');
    expect(savedEquipo().avisos['d-ana']).toEqual({ fecha: '2026-12-18', tareas: 2 });

    await user.click(within(dialog).getAllByRole('button', { name: 'Cerrar' }).at(-1)!);
    expect(within(card('Ana Pérez')).getByText('Último aviso: 18-12-2026, 2 tareas')).toBeInTheDocument();
  });

  it('lists who to notify and who has no email', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez', { correo: 'ana@example.com' }), dir('d-dib', 'Dibujante proyectista'), dir('d-libre', 'Persona libre', { correo: 'libre@example.com' })] });
    const { user } = await open();
    await screen.findByRole('listitem', { name: 'Ana Pérez' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Avisar a todos con pendientes' })).toBeEnabled());
    await waitFor(() => expect(within(card('Ana Pérez')).getByLabelText('Carga de Ana Pérez')).toHaveTextContent('2 tareas abiertas'));

    await user.click(screen.getByRole('button', { name: 'Avisar a todos con pendientes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Avisar a todos con pendientes' });
    const aAvisar = within(dialog).getByRole('region', { name: /A avisar/ });
    expect(within(aAvisar).getByText('Ana Pérez')).toBeInTheDocument();
    expect(within(aAvisar).getByRole('link', { name: 'Enviar por correo a Ana Pérez' })).toHaveAttribute('href', expect.stringMatching(/^mailto:ana@example\.com\?/));
    const sinCorreo = within(dialog).getByRole('region', { name: /Sin correo/ });
    expect(within(sinCorreo).getByText('Dibujante proyectista')).toBeInTheDocument();
    expect(within(sinCorreo).queryByRole('link')).not.toBeInTheDocument();
    // Whoever has nothing pending is not listed, only counted.
    expect(within(dialog).queryByText('Persona libre')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/1 persona activa no tiene pendientes/)).toBeInTheDocument();
  });

  it('asks before deleting and does not delete someone who is in a project team', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez'), dir('d-libre', 'Persona libre')] });
    const { user } = await open();
    await screen.findByRole('listitem', { name: 'Persona libre' });
    await waitFor(() => expect(within(card('Persona libre')).getByLabelText('Carga de Persona libre')).toHaveTextContent('0 tareas abiertas'));

    const menu = await (async () => {
      await user.click(within(card('Ana Pérez')).getByRole('button', { name: 'Más acciones de Ana Pérez' }));
      return screen.getByRole('menu');
    })();
    expect(within(menu).getByRole('menuitem', { name: 'Borrar' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');

    await chooseFromMenu(user, 'Más acciones de Persona libre', 'Borrar');
    const alert = await screen.findByRole('alertdialog', { name: 'Borrar persona' });
    expect(savedEquipo().personas.some((item) => item.id === 'd-libre')).toBe(true);
    await user.click(within(alert).getByRole('button', { name: 'Borrar persona' }));
    await waitFor(() => expect(savedEquipo().personas.some((item) => item.id === 'd-libre')).toBe(false));
  });

  it('imports the contractors invited in Cotizaciones only after confirming', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez')] });
    getCotizacionesStore().update(PROJECT_ID, (state) =>
      addInvitee(addRequest(state, sampleRequest({ id: 'r-esp', kind: 'especialidad', name: 'Instalaciones eléctricas', invitees: [] })), 'r-esp', invitee('i1', 'Electricidad Ejemplo Ltda', 'invitado', {}, { contact: 'contacto@example.com' })),
    );
    const { user } = await open();
    await screen.findByRole('listitem', { name: 'Ana Pérez' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Importar de Cotizaciones' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Importar de Cotizaciones' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Importar de Cotizaciones' });
    expect(within(dialog).getByText('Electricidad Ejemplo Ltda')).toBeInTheDocument();
    // Nothing happens until the person confirms.
    expect(savedEquipo().personas.some((item) => item.nombre === 'Electricidad Ejemplo Ltda')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Importar 1 empresa' }));

    const nueva = await screen.findByRole('listitem', { name: 'Electricidad Ejemplo Ltda' });
    expect(within(nueva).getByText('Contratista')).toBeInTheDocument();
    expect(savedEquipo().personas.find((item) => item.nombre === 'Electricidad Ejemplo Ltda')).toMatchObject({ tipo: 'contratista', empresa: 'Electricidad Ejemplo Ltda', correo: 'contacto@example.com', especialidad: 'Instalaciones eléctricas' });
  });

  it('creates a contractor with company, RUT, contract, rate and term, and refuses a wrong RUT', async () => {
    seed();
    const { user } = await open();
    await screen.findByRole('heading', { level: 1, name: 'Equipo de la empresa' });
    await user.click(screen.getByRole('button', { name: 'Nueva persona' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva persona' });
    await user.type(within(dialog).getByLabelText('Nombre'), 'Cubicaciones Ejemplo SpA');
    await user.selectOptions(within(dialog).getByLabelText('Área'), 'Estudios');
    await user.selectOptions(within(dialog).getByLabelText('Tipo'), 'contratista');
    await user.type(within(dialog).getByLabelText('Empresa'), 'Cubicaciones Ejemplo SpA');
    await user.type(within(dialog).getByLabelText('RUT de la empresa'), '76.123.456-9');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText(/El RUT no es válido/)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('RUT de la empresa'));
    await user.type(within(dialog).getByLabelText('RUT de la empresa'), '761234560');
    await user.selectOptions(within(dialog).getByLabelText('Contrato'), 'suma-alzada');
    await user.type(within(dialog).getByLabelText('Tarifa'), '3.5');
    await user.selectOptions(within(dialog).getByLabelText('Unidad de la tarifa'), 'UF total');
    await user.type(within(dialog).getByLabelText('Contrato desde'), '2026-12-01');
    await user.type(within(dialog).getByLabelText('Contrato hasta'), '2027-03-31');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nueva persona' })).not.toBeInTheDocument());
    expect(savedEquipo().personas.find((item) => item.nombre === 'Cubicaciones Ejemplo SpA')).toMatchObject({
      tipo: 'contratista',
      rutEmpresa: '76.123.456-0',
      contrato: 'suma-alzada',
      tarifa: 3.5,
      tarifaUnidad: 'UF total',
      contratoDesde: '2026-12-01',
      contratoHasta: '2027-03-31',
    });
  });
});

describe('Campana', () => {
  it('shows no number until someone says who they are, then counts the late tasks and the ones of today', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez')] });
    // The project already carries its link, as it does after the first visit to Equipo.
    const state = readState(localStorage.getItem(`gw:gestion:${PROJECT_ID}`))!;
    localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify({ ...state, equipo: state.equipo.map((item) => (item.id === 'a1' ? { ...item, directorioId: 'd-ana' } : item)) }));
    const { user } = await open(paths.projects());
    const bell = await screen.findByRole('button', { name: 'Mis tareas: elige quién eres' });
    expect(screen.queryByTestId('campana-count')).not.toBeInTheDocument();

    await user.click(bell);
    await user.selectOptions(screen.getByLabelText('Quién soy'), 'd-ana');
    // One late (t1) and one of today (t2); the delivered one does not count.
    await waitFor(() => expect(screen.getByTestId('campana-count')).toHaveTextContent('2'));
    expect(screen.getByRole('button', { name: 'Mis tareas: 1 vencida y 1 para hoy' })).toBeInTheDocument();
    expect(savedEquipo().yoId).toBe('d-ana');
    const list = screen.getByRole('list', { name: 'Tareas vencidas y para hoy' });
    expect(within(list).getByRole('link', { name: 'Pedir la boleta' })).toHaveAttribute('href', paths.gestionTarea(PROJECT_ID, 't1'));
  });
});

describe('Gestión: elegir del directorio', () => {
  it('adds a person of the directory to the team of the project, linked', async () => {
    seed({ directorio: [dir('d-ana', 'Ana Pérez'), dir('d-nueva', 'Nueva persona', { correo: 'nueva@example.com', area: 'Legal' })] });
    const { user } = await open(paths.gestion(PROJECT_ID));
    await user.click(await screen.findByRole('button', { name: 'Elegir del directorio' }));
    const dialog = await screen.findByRole('dialog', { name: 'Elegir del directorio' });
    // Ana is already in the team, so she is not offered again.
    expect(within(dialog).queryByRole('checkbox', { name: /Ana Pérez/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: /Nueva persona/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Agregar 1 persona' }));

    await waitFor(() => {
      const project = readState(localStorage.getItem(`gw:gestion:${PROJECT_ID}`))!;
      expect(project.equipo.find((item) => item.nombre === 'Nueva persona')).toMatchObject({ directorioId: 'd-nueva', contacto: 'nueva@example.com', area: 'Legal', responsableEstudio: false });
    });
  });
});
