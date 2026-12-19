import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import type { Project } from '../api/types';
import { paths } from './paths';
import { filterProjects } from './projectFilter';
import { ProjectSwitcher } from './ProjectSwitcher';

const PROJECTS: Project[] = [
  { id: 'p-old', name: 'Sede vecinal Pudahuel', created_at: '2026-10-01T12:00:00Z' },
  { id: 'p-new', name: 'Edificio Ñuñoa Área Técnica', created_at: '2026-12-01T12:00:00Z' },
  { id: 'p-mid', name: 'Bodega Quilicura', created_at: '2026-11-01T12:00:00Z' },
];

function client(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    ...createMockClient(),
    listProjects: async () => structuredClone(PROJECTS),
    getProject: async (id) => {
      const found = PROJECTS.find((project) => project.id === id);
      if (!found) throw new ApiError(404, 'not_found', 'project not found');
      return structuredClone(found);
    },
    ...overrides,
  };
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

/** The switcher alone at `path`, with the current path printed next to it. */
function renderSwitcher(path: string, api: ApiClient = client(), mock = false) {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <ProjectSwitcher mock={mock} />
            <Where />
            <button type="button">Afuera</button>
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider client={api}>
        <RouterProvider router={router} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), api };
}

const trigger = () => document.querySelector('.gw-switcher__button') as HTMLButtonElement;
const field = () => screen.getByRole('combobox', { name: 'Buscar proyecto' });
const options = () => within(screen.getByRole('listbox', { name: 'Proyectos' })).getAllByRole('option');
const where = () => screen.getByTestId('where').textContent;

describe('filterProjects', () => {
  it('puts the newest first and matches every word without minding accents or case', () => {
    expect(filterProjects(PROJECTS, '').map((p) => p.id)).toEqual(['p-new', 'p-mid', 'p-old']);
    expect(filterProjects(PROJECTS, 'nunoa AREA').map((p) => p.id)).toEqual(['p-new']);
    expect(filterProjects(PROJECTS, 'tecnica edificio').map((p) => p.id)).toEqual(['p-new']);
    expect(filterProjects(PROJECTS, 'casa')).toEqual([]);
  });
});

describe('project switcher of the top bar', () => {
  it('says «Proyectos» outside a project', async () => {
    renderSwitcher(paths.projects());
    expect(screen.getByRole('button', { name: 'Proyectos' })).toBeInTheDocument();
  });

  it('shows the name of the open project inside one', async () => {
    renderSwitcher(paths.itemizado('p-mid'));
    expect(await screen.findByRole('button', { name: 'Bodega Quilicura' })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('keeps the name in aria-label, for the compact bar that shows only the icon', async () => {
    renderSwitcher(paths.itemizado('p-mid'));
    expect(await screen.findByRole('button', { name: 'Bodega Quilicura' })).toHaveAttribute('aria-label', 'Bodega Quilicura');
  });

  it('shows every project name whole in the list, never cut with an ellipsis', async () => {
    const user = userEvent.setup();
    renderSwitcher(paths.projects());
    await user.click(screen.getByRole('button', { name: 'Proyectos' }));
    await waitFor(() => expect(options()).toHaveLength(3));
    for (const option of options()) expect(option.querySelector('.gw-switcher__name')).not.toHaveClass('gw-switcher__label');
  });

  it.each([
    ['Presupuesto', paths.presupuesto('p-mid')],
    ['Versiones', paths.versiones('p-mid')],
    ['Licitación', paths.licitacion('p-mid')],
  ])('shows the name of the open project on %s too', async (_tab, path) => {
    renderSwitcher(path);
    expect(await screen.findByRole('button', { name: 'Bodega Quilicura' })).toBeInTheDocument();
  });

  it('falls back to «Proyectos» when the open project cannot be read', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderSwitcher(paths.project('p-gone'));
    expect(await screen.findByRole('button', { name: 'Proyectos' })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('opens on a click with the search focused and the projects newest first, the open one marked', async () => {
    const { user } = renderSwitcher(paths.project('p-old'));
    await user.click(await screen.findByRole('button', { name: 'Sede vecinal Pudahuel' }));

    expect(screen.getByRole('dialog', { name: 'Cambiar de proyecto' })).toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(field()).toHaveAttribute('placeholder', 'Buscar proyecto');
    await waitFor(() => expect(options()).toHaveLength(3));
    expect(options().map((option) => option.textContent)).toEqual([
      'Edificio Ñuñoa Área Técnica',
      'Bodega Quilicura',
      'Sede vecinal Pudahuel',
    ]);
    const current = options()[2];
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(current.querySelector('.gw-switcher__check')).not.toBeNull();
    expect(options()[0]).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Ver todos los proyectos' })).toHaveAttribute('href', paths.projects());
  });

  it('opens with ArrowDown on the button', async () => {
    const { user } = renderSwitcher(paths.projects());
    trigger().focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('dialog', { name: 'Cambiar de proyecto' })).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('filters by name without minding accents or case', async () => {
    const { user } = renderSwitcher(paths.projects());
    await user.click(trigger());
    await waitFor(() => expect(options()).toHaveLength(3));

    await user.type(field(), 'nunoa area');
    expect(options().map((option) => option.textContent)).toEqual(['Edificio Ñuñoa Área Técnica']);

    await user.clear(field());
    await user.type(field(), 'casa');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Sin resultados para «casa»')).toBeInTheDocument();
  });

  it('moves with the arrows from the search and opens the project with Enter', async () => {
    const { user } = renderSwitcher(paths.projects());
    await user.click(trigger());
    await waitFor(() => expect(options()).toHaveLength(3));

    expect(field()).toHaveAttribute('aria-activedescendant', options()[0].id);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(options()[2]).toHaveAttribute('aria-selected', 'true');
    expect(field()).toHaveAttribute('aria-activedescendant', options()[2].id);
    await user.keyboard('{ArrowUp}');
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Enter}');
    expect(where()).toBe(paths.resumen('p-mid'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('opens the project clicked in the list', async () => {
    const { user } = renderSwitcher(paths.projects());
    await user.click(trigger());
    await waitFor(() => expect(options()).toHaveLength(3));
    await user.click(options()[2]);
    expect(where()).toBe(paths.resumen('p-old'));
  });

  it('closes with Escape and gives the focus back to the button', async () => {
    const { user } = renderSwitcher(paths.projects());
    await user.click(trigger());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('closes with a click outside', async () => {
    const { user } = renderSwitcher(paths.projects());
    await user.click(trigger());
    await user.click(screen.getByRole('button', { name: 'Afuera' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a skeleton while the projects load', async () => {
    const { user } = renderSwitcher(paths.projects(), client({ listProjects: () => new Promise<Project[]>(() => {}) }));
    await user.click(trigger());
    expect(screen.getByLabelText('Cargando proyectos')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('says what failed by its code, not the server text, and retries', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    const listProjects = async () => {
      calls += 1;
      if (calls === 1) throw new ApiError(500, 'internal_error', 'stack trace from the server');
      return structuredClone(PROJECTS);
    };
    const { user } = renderSwitcher(paths.projects(), client({ listProjects }));
    await user.click(trigger());

    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('stack trace');
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(options()).toHaveLength(3));
    spy.mockRestore();
  });

  it('says «Sin proyectos» when there are none, and keeps the way to the list', async () => {
    const { user } = renderSwitcher(paths.projects(), client({ listProjects: async () => [] }));
    await user.click(trigger());
    expect(await screen.findByText('Sin proyectos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver todos los proyectos' })).toBeInTheDocument();
  });

  it('marks the seeded projects as «Ejemplo» only on the simulation', async () => {
    const seeded = createMockClient({ seed: true });
    const { user } = renderSwitcher(paths.projects(), seeded, true);
    await user.click(trigger());
    await waitFor(() => expect(options().length).toBeGreaterThan(0));
    const seededNames = await Promise.all([MOCK_SEED.projectId, MOCK_SEED.buildingProjectId].map(async (id) => (await seeded.getProject(id)).name));
    const tagged = options().filter((option) => within(option).queryByText('Ejemplo'));
    expect(tagged.map((option) => option.textContent?.replace('Ejemplo', '')).sort()).toEqual(seededNames.sort());

    // A project made in the session is not a sample.
    await seeded.createProject('Casa nueva');
    await user.keyboard('{Escape}');
    await user.click(trigger());
    await waitFor(() => expect(options().some((option) => option.textContent?.startsWith('Casa nueva'))).toBe(true));
    const fresh = options().find((option) => option.textContent?.startsWith('Casa nueva'));
    expect(fresh).not.toHaveTextContent('Ejemplo');
  });

  it('shows no «Ejemplo» tag off the simulation', async () => {
    const { user } = renderSwitcher(paths.projects(), createMockClient({ seed: true }), false);
    await user.click(trigger());
    await waitFor(() => expect(options().length).toBeGreaterThan(0));
    expect(screen.queryByText('Ejemplo')).not.toBeInTheDocument();
  });
});
