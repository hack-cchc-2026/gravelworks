import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import css from './project.css?raw';
import { ProjectLayout } from './ProjectLayout';
import { availableStages, projectRouteHandle, STAGES, stageOfPath, tabOfPath, tabPath } from './stages';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

const stagesGroup = () => screen.getByRole('group', { name: 'Etapas del proyecto' });
const tabs = () => screen.getByRole('navigation', { name: 'Secciones del proyecto' });
const tabNames = () => within(tabs()).queryAllByRole('link').map((link) => link.textContent);
const pressed = () => within(stagesGroup()).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

const Screen = ({ name }: { name: string }) => <p>{name} aquí</p>;

/** The project layout over only these child routes: what the router offers is what the head shows. */
function openRoutes(children: RouteObject[], path: string) {
  const router = createMemoryRouter(
    [{ path: 'projects/:projectId', element: <ProjectLayout />, handle: projectRouteHandle(children), children }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider client={fixtureClient()}>
        <RouterProvider router={router} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('stages data', () => {
  it('lists the three stages with the tabs of each, in order', () => {
    expect(STAGES.map((stage) => [stage.label, stage.tabs.map((tab) => tab.label)])).toEqual([
      ['Medir', ['Hojas', '3D']],
      ['Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
      ['Licitar', ['Gestión', 'Entregables', 'Pendientes', 'Versiones', 'Cotizaciones']],
    ]);
  });

  it('points each tab to the same path as the paths of the app', () => {
    const byLabel = (label: string) => STAGES.flatMap((stage) => stage.tabs).find((tab) => tab.label === label)!;
    expect(tabPath('p1', byLabel('Hojas'))).toBe(paths.project('p1'));
    expect(tabPath('p1', byLabel('Itemizado'))).toBe(paths.itemizado('p1'));
    expect(tabPath('p1', byLabel('Entregables'))).toBe(paths.entregables('p1'));
    expect(tabPath('p1', byLabel('Pendientes'))).toBe(paths.pendientes('p1'));
    expect(tabPath('p1', byLabel('Versiones'))).toBe(paths.versiones('p1'));
    expect(tabPath('p1', byLabel('3D'))).toBe(paths.vista3d('p1'));
  });

  it('keeps only the tabs with a route, and drops a stage left without tabs', () => {
    const stages = availableStages(['', 'itemizado', 'pendientes']);
    expect(stages.map((stage) => [stage.id, stage.tabs.map((tab) => tab.label)])).toEqual([
      ['medir', ['Hojas']],
      ['presupuestar', ['Itemizado']],
      ['licitar', ['Pendientes']],
    ]);
    expect(availableStages(['itemizado']).map((stage) => stage.id)).toEqual(['presupuestar']);
  });

  it('reads the segments of the project routes, the index as an empty one', () => {
    expect(projectRouteHandle([{ index: true }, { path: 'itemizado' }, { path: '3d' }])).toEqual({ tabs: ['', 'itemizado', '3d'] });
  });

  it('finds the stage and the tab of a path; a deeper path and the editor stay in their stage', () => {
    const stage = (pathname: string) => stageOfPath(pathname)?.id ?? null;
    expect(stage(paths.project('p1'))).toBe('medir');
    expect(stage(paths.vista3d('p1'))).toBe('medir');
    expect(stage(paths.page('p1', 'pg-1'))).toBe('medir');
    expect(stage(paths.itemizado('p1'))).toBe('presupuestar');
    expect(stage(paths.licitacion('p1'))).toBe('presupuestar');
    expect(stage(paths.pendientes('p1'))).toBe('licitar');
    expect(stage(paths.versiones('p1') + '/')).toBe('licitar');
    expect(stage(paths.projects())).toBeNull();
    expect(stage(`${paths.project('p1')}/algo-que-no-existe`)).toBeNull();
    expect(tabOfPath(paths.licitacion('p1'), STAGES[1])?.label).toBe('Itemizado');
  });
});

describe('the stages in the head of the project', () => {
  it.each([
    [paths.project(PROJECT_ID), 'Medir', ['Hojas', '3D']],
    [paths.vista3d(PROJECT_ID), 'Medir', ['Hojas', '3D']],
    [paths.itemizado(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
    [paths.licitacion(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
    [paths.presupuesto(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
    [paths.materiales(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
    [paths.flujo(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Presupuesto', 'Materiales', 'Flujo de caja', 'Gastos generales', 'Notas']],
    [paths.pendientes(PROJECT_ID), 'Licitar', ['Gestión', 'Entregables', 'Pendientes', 'Versiones', 'Cotizaciones']],
    [paths.versiones(PROJECT_ID), 'Licitar', ['Gestión', 'Entregables', 'Pendientes', 'Versiones', 'Cotizaciones']],
  ])('on %s marks %s and lists only its tabs', async (path, stage, names) => {
    renderApp(path, { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
    expect(pressed()).toEqual([stage]);
    expect(within(stagesGroup()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Medir', 'Presupuestar', 'Licitar']);
    expect(tabNames()).toEqual(names);
  });

  it('goes to the first tab of a stage when you click it', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });

    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Licitar' })));
    expect(router.state.location.pathname).toBe(paths.gestion(PROJECT_ID));
    expect(pressed()).toEqual(['Licitar']);

    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Presupuestar' })));
    expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID));
    expect(pressed()).toEqual(['Presupuestar']);

    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Medir' })));
    expect(router.state.location.pathname).toBe(paths.project(PROJECT_ID));
  });

  it('does not take you off your tab when you click the stage you are in', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.versiones(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Licitar' })));
    expect(router.state.location.pathname).toBe(paths.versiones(PROJECT_ID));
  });

  it('does not show a tab whose route does not exist', async () => {
    openRoutes([{ index: true, element: <Screen name="Hojas" /> }, { path: 'pendientes', element: <Screen name="Pendientes" /> }], paths.pendientes(PROJECT_ID));
    await screen.findByText('Pendientes aquí');
    expect(tabNames()).toEqual(['Pendientes']);
    // Presupuestar has no route at all, so it has no button either.
    expect(within(stagesGroup()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Medir', 'Licitar']);
    expect(screen.queryByRole('link', { name: 'Resumen' })).not.toBeInTheDocument();
  });

  it('adds a tab to its stage just by adding its route', async () => {
    openRoutes(
      [
        { index: true, element: <Screen name="Hojas" /> },
        { path: 'pendientes', element: <Screen name="Pendientes" /> },
        { path: 'gestion', element: <Screen name="Gestión" /> },
        { path: 'cotizaciones', element: <Screen name="Cotizaciones" /> },
      ],
      paths.pendientes(PROJECT_ID),
    );
    await screen.findByText('Pendientes aquí');
    // In the order of the stage, not of the router.
    expect(tabNames()).toEqual(['Gestión', 'Pendientes', 'Cotizaciones']);
    const user = userEvent.setup();
    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Medir' })));
    await screen.findByText('Hojas aquí');
    // The first tab of Licitar is now Gestión.
    await act(() => user.click(within(stagesGroup()).getByRole('button', { name: 'Licitar' })));
    await screen.findByText('Gestión aquí');
  });

  it('shows Resumen before the stages and outside of them only when its route exists', async () => {
    openRoutes(
      [
        { index: true, element: <Screen name="Hojas" /> },
        { path: 'resumen', element: <Screen name="Resumen" /> },
        { path: 'pendientes', element: <Screen name="Pendientes" /> },
      ],
      `${paths.project(PROJECT_ID)}/resumen`,
    );
    await screen.findByText('Resumen aquí');
    const overview = screen.getByRole('link', { name: 'Resumen' });
    expect(overview).toHaveAttribute('aria-current', 'page');
    // Before the stages in the head, and not one of them.
    expect(overview.compareDocumentPosition(stagesGroup()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(stagesGroup()).queryByRole('button', { name: 'Resumen' })).not.toBeInTheDocument();
    // On the summary no stage is marked and there are no tabs.
    expect(pressed()).toEqual([]);
    expect(screen.queryByRole('navigation', { name: 'Secciones del proyecto' })).not.toBeInTheDocument();

    await act(() => userEvent.setup().click(within(stagesGroup()).getByRole('button', { name: 'Licitar' })));
    await screen.findByText('Pendientes aquí');
    expect(screen.getByRole('link', { name: 'Resumen' })).not.toHaveAttribute('aria-current');
  });
});

describe('the assistant of the editor', () => {
  it('is in the Medir stage and offers its prompts', async () => {
    // The sample project of the mock, which has a conversation to open (the fixture client has none).
    renderApp(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[0]));
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Preguntar' }, { timeout: 5000 }));
    const list = await screen.findByRole('list', { name: 'Ejemplos de la etapa Medir' }, { timeout: 5000 });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Mide los muros de esta planta',
      'Cuenta las puertas y ventanas',
      'Calcula el área de las losas',
    ]);
  });
});

describe('the head of the project is one row', () => {
  it('keeps the actions in the same row as the title, the stages and the tabs, with no second row', async () => {
    renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });
    const slot = screen.getByTestId('project-actions');
    expect(await within(slot).findByRole('button', { name: 'Descargar' })).toBeInTheDocument();

    // Every piece is an item of the one bar: no wrapper rows. Resumen, the stages and the tabs share a box that is
    // `display: contents` on a wide screen (it is the strip that scrolls on a phone), so they are items of the bar too.
    const bar = slot.parentElement!;
    expect(bar).toHaveClass('gw-project__bar');
    const children = [...bar.children];
    const nav = screen.getByTestId('project-nav');
    expect(children).toContain(screen.getByRole('heading', { level: 1 }).parentElement);
    expect(children).toContain(nav);
    expect([...nav.children]).toContain(stagesGroup());
    expect([...nav.children]).toContain(tabs());
    // The actions come last, after the tabs: the right end of the row.
    expect(children.indexOf(slot)).toBe(children.length - 1);
    expect(children.indexOf(slot)).toBeGreaterThan(children.indexOf(nav));
    expect(bar.querySelector('.gw-project__row')).toBeNull();
  });

  it('pushes the actions to the right end of the row and lets the note give way', () => {
    // The declarations of the rule that starts with the selector, after any comment above it.
    const rule = (selector: string) => css.split('}').find((block) => block.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`)) ?? '';
    expect(rule('.gw-project__actions')).toMatch(/margin-left:\s*auto/);
    expect(rule('.gw-project__bar')).toMatch(/flex-wrap:\s*wrap/);
    // The note takes what is left over and never pushes the actions down.
    expect(rule('.gw-project__note')).toMatch(/flex:\s*1 1 0/);
    // The box of Resumen, the stages and the tabs is not there on a wide screen.
    expect(rule('.gw-project__nav')).toMatch(/display:\s*contents/);
  });
});
