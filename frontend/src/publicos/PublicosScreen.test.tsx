import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ProyectosLayout } from '../cartera/ProyectosLayout';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_MOCK } from '../api';
import { chooseFromMenu } from '../test/menus';
import { fichaUrl, todayIso, type PublicProject } from './model';
import type { LookupResult } from './mercadoPublico';
import { PublicosScreen } from './PublicosScreen';
import { STORAGE_KEY, createLocalStoragePublicosStore, setPublicosStore } from './store';
import { formatDate } from '../lib/format';

const PROJECTS: PublicProject[] = [
  { id: 'a', name: 'Multicancha Peñalolén', organismo: 'I Municipalidad de Peñalolén', code: '2403-97-LP26', url: fichaUrl('2403-97-LP26'), tenderStage: 'licitacion', closesAt: '2027-01-06', currency: 'CLP', estimatedAmount: 157554303 },
  { id: 'b', name: 'Sede social Iquique', code: '2405-109-LP26', url: fichaUrl('2405-109-LP26'), tenderStage: 'adjudicado', currency: 'CLP', awardedAmount: 143574187, supplier: 'Zuva SPA' },
  { id: 'c', name: 'Sede social Ovalle', tenderStage: 'adjudicado', manualStage: 'construccion', progress: 40, updatedAt: '2026-12-10' },
  { id: 'd', name: 'Quinta Monroy', url: 'https://www.archdaily.com/10775/quinta-monroy-elemental', manualStage: 'terminado', progress: 100, updatedAt: '2026-12-19' },
  { id: 'e', name: 'Solo el nombre' },
];

function start(projects: PublicProject[] = PROJECTS, lookup?: (code: string) => Promise<LookupResult>) {
  setPublicosStore(createLocalStoragePublicosStore(localStorage));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  // Inside the section layout, as in the app: the title and the tabs come from ProyectosLayout.
  const router = createMemoryRouter([{ element: <ProyectosLayout />, children: [{ path: '/publicos', element: <PublicosScreen lookup={lookup} /> }] }], { initialEntries: ['/publicos'] });
  render(<RouterProvider router={router} />);
  return userEvent.setup();
}

const list = () => screen.getByRole('list', { name: 'Proyectos públicos' });
const rowOf = (name: string) => within(list()).getByRole('heading', { name }).closest('li') as HTMLElement;
/** «Guardar» sits in the foot of the dialog, outside the form it submits. */
const saveButton = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' });
const saved = (): PublicProject[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');

beforeEach(() => localStorage.clear());
afterEach(() => {
  setPublicosStore(null);
  localStorage.clear();
});

describe('counts and filters', () => {
  it('shows how many projects are in each stage and hides the stages with none', () => {
    start();
    const stats = within(screen.getByRole('list', { name: 'Proyectos por etapa' }));
    expect(stats.getByRole('button', { name: /^5\s*Todos$/ })).toBeInTheDocument();
    expect(stats.getByRole('button', { name: /^2\s*En licitación$/ })).toBeInTheDocument();
    expect(stats.getByRole('button', { name: /^1\s*Adjudicado$/ })).toBeInTheDocument();
    expect(stats.getByRole('button', { name: /^1\s*En construcción$/ })).toBeInTheDocument();
    expect(stats.getByRole('button', { name: /^1\s*Terminado$/ })).toBeInTheDocument();
    expect(stats.queryByText('Cerrada sin adjudicar')).not.toBeInTheDocument();
  });

  it('filters the list by stage and goes back to all', async () => {
    const user = start();
    const stats = within(screen.getByRole('list', { name: 'Proyectos por etapa' }));
    await user.click(stats.getByRole('button', { name: /En construcción/ }));
    expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Sede social Ovalle']);
    expect(stats.getByRole('button', { name: /En construcción/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(stats.getByRole('button', { name: /En construcción/ }));
    expect(within(list()).getAllByRole('heading')).toHaveLength(5);

    await user.click(stats.getByRole('button', { name: /Terminado/ }));
    expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Quinta Monroy']);
    await user.click(stats.getByRole('button', { name: /^5\s*Todos$/ }));
    expect(within(list()).getAllByRole('heading')).toHaveLength(5);
  });
});

describe('rows', () => {
  it('shows name, organismo, tender link, stage and progress with a bar', () => {
    start();
    const penalolen = within(rowOf('Multicancha Peñalolén'));
    expect(penalolen.getByText('En licitación')).toBeInTheDocument();
    expect(penalolen.getByText('I Municipalidad de Peñalolén')).toBeInTheDocument();
    expect(penalolen.getByRole('link', { name: /Licitación 2403-97-LP26/ })).toHaveAttribute('href', fichaUrl('2403-97-LP26'));
    expect(penalolen.getByText(/Monto estimado \$157\.554\.303/)).toBeInTheDocument();

    const ovalle = within(rowOf('Sede social Ovalle'));
    expect(ovalle.getByText('En construcción')).toBeInTheDocument();
    expect(ovalle.getByRole('progressbar', { name: /Avance de obra de Sede social Ovalle/ })).toHaveAttribute('aria-valuenow', '40');
    expect(ovalle.getByText('40%')).toBeInTheDocument();
    expect(ovalle.getByText(/Etapa y avance actualizados el/)).toBeInTheDocument();

    expect(within(rowOf('Sede social Iquique')).getByText(/Adjudicado a Zuva SPA por \$143\.574\.187/)).toBeInTheDocument();
    expect(within(rowOf('Quinta Monroy')).getByRole('link', { name: /Ver fuente \(archdaily\.com\)/ })).toBeInTheDocument();
  });

  it('does not write a missing field: no «sin dato», no zero, no bar', () => {
    start();
    const bare = rowOf('Solo el nombre');
    expect(bare.querySelector('[role="progressbar"]')).toBeNull();
    expect(bare.querySelector('a')).toBeNull();
    expect(bare.textContent).not.toMatch(/sin dato|\$0|\b0%|Monto|Cierre|Adjudic(ado|ación) /i);
    // The licitación row has no progress and no supplier either.
    const penalolen = rowOf('Multicancha Peñalolén');
    expect(penalolen.querySelector('[role="progressbar"]')).toBeNull();
    expect(penalolen.textContent).not.toMatch(/Adjudicado a|sin dato/i);
  });

  it('has an empty state with a way to add', () => {
    start([]);
    expect(screen.getByText('Todavía no hay proyectos públicos.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Proyectos por etapa' })).not.toBeInTheDocument();
  });

  it('offers the other view of Proyectos as a tab', () => {
    start();
    expect(screen.getByRole('link', { name: 'Proyectos públicos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Mis proyectos' })).toHaveAttribute('href', '/projects');
  });
});

describe('agregar por código', () => {
  const found: LookupResult = {
    ok: true,
    data: { code: '2405-109-LP26', name: 'Sede social Huantajaya', organismo: 'I Municipalidad de Iquique', region: 'Región de Tarapacá', tenderStage: 'adjudicado', awardedAt: '2026-10-13', currency: 'CLP', awardedAmount: 143574187, supplier: 'Zuva SPA' },
  };

  it('brings the tender data, and the stage of the work and its progress are written by hand', async () => {
    const lookup = vi.fn(async () => found);
    const user = start([], lookup);
    await user.click(screen.getAllByRole('button', { name: 'Agregar por código' })[0]);
    await user.type(screen.getByLabelText('Código de licitación'), '2405-109-lp26');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(lookup).toHaveBeenCalledWith('2405-109-LP26');
    const form = await screen.findByRole('form', { name: 'Agregar proyecto público' });
    expect(within(form).getByLabelText('Nombre del proyecto')).toHaveValue('Sede social Huantajaya');
    expect(within(form).getByLabelText('Etapa')).toHaveValue('adjudicado');
    expect(within(form).queryByLabelText('Avance de obra (%)')).not.toBeInTheDocument();

    await user.selectOptions(within(form).getByLabelText('Etapa'), 'construccion');
    await user.type(within(form).getByLabelText('Avance de obra (%)'), '35');
    await user.click(saveButton());

    const row = within(rowOf('Sede social Huantajaya'));
    expect(row.getByText('En construcción')).toBeInTheDocument();
    expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '35');
    expect(row.getByText(new RegExp(`actualizados el ${formatDate(todayIso())}`))).toBeInTheDocument();
    expect(saved()[0]).toMatchObject({ code: '2405-109-LP26', tenderStage: 'adjudicado', manualStage: 'construccion', progress: 35, supplier: 'Zuva SPA', url: fichaUrl('2405-109-LP26') });
    // The form closed.
    expect(screen.queryByRole('form', { name: 'Agregar proyecto público' })).not.toBeInTheDocument();
  });

  it('opens the form to fill in by hand, with the code and the link to the page, when Mercado Público cannot answer', async () => {
    const user = start([], async () => ({ ok: false, reason: 'unavailable' }));
    await user.click(screen.getAllByRole('button', { name: 'Agregar por código' })[0]);
    await user.type(screen.getByLabelText('Código de licitación'), '2405-109-LP26');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    const form = await screen.findByRole('form', { name: 'Agregar proyecto público' });
    expect(within(form).getByText(/No pudimos consultar Mercado Público/)).toBeInTheDocument();
    expect(within(form).getByRole('link', { name: /Ver la ficha en Mercado Público/ })).toHaveAttribute('href', fichaUrl('2405-109-LP26'));
    expect(within(form).getByLabelText('Código de licitación')).toHaveValue('2405-109-LP26');

    await user.click(saveButton());
    expect(await within(form).findByText('Escribe el nombre del proyecto.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Nombre del proyecto'), 'Sede a mano');
    await user.click(saveButton());
    expect(within(rowOf('Sede a mano')).getByRole('link', { name: /Licitación 2405-109-LP26/ })).toBeInTheDocument();
  });

  it('says so when the tender does not exist', async () => {
    const user = start([], async () => ({ ok: false, reason: 'not_found' }));
    await user.click(screen.getAllByRole('button', { name: 'Agregar por código' })[0]);
    await user.type(screen.getByLabelText('Código de licitación'), '1-1-LP26');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText(/no tiene una licitación con ese código/)).toBeInTheDocument();
  });

  it('rejects something that is not a code, and a code already in the list, without asking', async () => {
    const lookup = vi.fn(async () => found);
    const user = start(PROJECTS, lookup);
    await user.click(screen.getAllByRole('button', { name: 'Agregar por código' })[0]);
    const input = screen.getByLabelText('Código de licitación');
    await user.type(input, 'hola');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('El código se ve así: 2405-109-LP26.');

    await user.clear(input);
    await user.type(input, '2403-97-lp26');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ese código ya está en la lista.');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('lets a project be written by hand with no code', async () => {
    const user = start([]);
    await user.click(screen.getAllByRole('button', { name: 'Agregar por código' })[0]);
    await user.click(screen.getByRole('button', { name: 'Completar a mano' }));
    const form = screen.getByRole('form', { name: 'Agregar proyecto público' });
    await user.type(within(form).getByLabelText('Nombre del proyecto'), 'Escuela de Alto Hospicio');
    await user.selectOptions(within(form).getByLabelText('Etapa'), 'terminado');
    // Finished work offers 100 and it can be changed.
    expect(within(form).getByLabelText('Avance de obra (%)')).toHaveValue('100');
    await user.click(saveButton());
    const row = within(rowOf('Escuela de Alto Hospicio'));
    expect(row.getByText('Terminado')).toBeInTheDocument();
    expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(row.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('row actions', () => {
  it('edits the stage and the progress by hand and dates the change', async () => {
    const user = start();
    await chooseFromMenu(user, 'Acciones de Sede social Ovalle', 'Editar');
    const form = screen.getByRole('form', { name: 'Editar proyecto público' });
    expect(within(form).getByLabelText('Avance de obra (%)')).toHaveValue('40');
    await user.clear(within(form).getByLabelText('Avance de obra (%)'));
    await user.type(within(form).getByLabelText('Avance de obra (%)'), '65');
    await user.click(saveButton());
    expect(within(rowOf('Sede social Ovalle')).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '65');
    expect(saved().find((p) => p.id === 'c')).toMatchObject({ progress: 65, manualStage: 'construccion', updatedAt: todayIso() });
  });

  it('rejects a progress out of range', async () => {
    const user = start();
    await chooseFromMenu(user, 'Acciones de Sede social Ovalle', 'Editar');
    const form = screen.getByRole('form', { name: 'Editar proyecto público' });
    await user.clear(within(form).getByLabelText('Avance de obra (%)'));
    await user.type(within(form).getByLabelText('Avance de obra (%)'), '140');
    await user.click(saveButton());
    expect(await within(form).findByText(/entero entre 0 y 100/)).toBeInTheDocument();
    expect(saved().find((p) => p.id === 'c')?.progress).toBe(40);
  });

  it('edits in a dialog that closes on save, on «Cancelar» and on Esc', async () => {
    const user = start();
    await chooseFromMenu(user, 'Acciones de Sede social Ovalle', 'Editar');
    expect(screen.getByRole('dialog', { name: 'Editar proyecto público' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await chooseFromMenu(user, 'Acciones de Sede social Ovalle', 'Editar');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await chooseFromMenu(user, 'Acciones de Sede social Ovalle', 'Editar');
    await user.click(saveButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before removing, and cancelling keeps the project', async () => {
    const user = start();
    await chooseFromMenu(user, 'Acciones de Sede social Iquique', 'Quitar de la lista');
    const question = screen.getByRole('alertdialog', { name: 'Quitar Sede social Iquique' });
    expect(saved()).toHaveLength(5);
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(saved()).toHaveLength(5);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Acciones de Sede social Iquique' })).toHaveFocus());

    await chooseFromMenu(user, 'Acciones de Sede social Iquique', 'Quitar de la lista');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar' }));
    expect(screen.queryByRole('heading', { name: 'Sede social Iquique' })).not.toBeInTheDocument();
    expect(saved().map((p) => p.id)).not.toContain('b');
  });

  it('falls back to all when the filter loses its last project', async () => {
    const user = start();
    const stats = within(screen.getByRole('list', { name: 'Proyectos por etapa' }));
    await user.click(stats.getByRole('button', { name: /Terminado/ }));
    await chooseFromMenu(user, 'Acciones de Quinta Monroy', 'Quitar de la lista');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar' }));
    expect(within(list()).getAllByRole('heading')).toHaveLength(4);
  });

  it('reads the tender again and keeps the work stage and progress', async () => {
    const lookup = vi.fn(async (): Promise<LookupResult> => ({ ok: true, data: { code: '2405-109-LP26', name: 'Sede social Iquique', tenderStage: 'adjudicado', supplier: 'Otro SPA' } }));
    const user = start([{ id: 'b', name: 'Vieja', code: '2405-109-LP26', tenderStage: 'licitacion', manualStage: 'construccion', progress: 20, updatedAt: '2026-12-10' }], lookup);
    await chooseFromMenu(user, 'Acciones de Vieja', 'Actualizar desde Mercado Público');
    await screen.findByRole('heading', { name: 'Sede social Iquique' });
    expect(saved()[0]).toMatchObject({ name: 'Sede social Iquique', tenderStage: 'adjudicado', manualStage: 'construccion', progress: 20, supplier: 'Otro SPA' });
  });

  it('tells when the tender could not be read again, and changes nothing', async () => {
    const user = start([PROJECTS[1]], async () => ({ ok: false, reason: 'unavailable' }));
    await chooseFromMenu(user, 'Acciones de Sede social Iquique', 'Actualizar desde Mercado Público');
    expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos consultar Mercado Público/);
    expect(saved()[0]).toEqual(PROJECTS[1]);
  });

  it('has no tender action for a project without a code', async () => {
    const user = start();
    await user.click(screen.getByRole('button', { name: 'Acciones de Quinta Monroy' }));
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Mercado Público/ })).not.toBeInTheDocument();
  });
});

describe('example projects', () => {
  it('show up with the app store only against the in-memory API', () => {
    // CI runs the tests with and without VITE_API_MOCK=1, so this checks whichever side the build is on.
    setPublicosStore(null);
    localStorage.clear();
    const router = createMemoryRouter([{ path: '/publicos', element: <PublicosScreen /> }], { initialEntries: ['/publicos'] });
    render(<RouterProvider router={router} />);
    if (IS_MOCK) {
      expect(screen.getByRole('heading', { name: 'Quinta Monroy, Iquique' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Licitación 2405-109-LP26/ })).toHaveAttribute('href', fichaUrl('2405-109-LP26'));
    } else {
      expect(screen.getByText('Todavía no hay proyectos públicos.')).toBeInTheDocument();
    }
  });
});
