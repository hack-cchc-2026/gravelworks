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
import headCss from '../ui/page-header.css?raw';
import css from './project.css?raw';
import { ProjectLayout } from './ProjectLayout';
import { availableStages, DESARROLLAR_STAGE, projectRouteHandle, STAGES, stageOfPath, tabGroups, tabOfPath, tabPath } from './stages';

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
      ['Medir', ['Hojas', 'Cubicación']],
      ['Presupuestar', ['Itemizado', 'Precios unitarios', 'Materiales', 'Gastos generales', 'Presupuesto', 'Flujo de caja', 'Supuestos', 'Propuesta', 'Notas']],
      ['Licitar', ['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']],
    ]);
  });

  it('groups the nine tabs of Presupuestar in four, without losing any (INI-108)', () => {
    const presupuestar = STAGES.find((stage) => stage.id === 'presupuestar')!;
    expect(tabGroups(presupuestar).map((group) => [group.label, group.tabs.map((tab) => tab.label)])).toEqual([
      ['Itemizado', ['Itemizado']],
      ['Costos', ['Precios unitarios', 'Materiales', 'Gastos generales']],
      ['Presupuesto', ['Presupuesto', 'Flujo de caja', 'Supuestos']],
      ['Propuesta', ['Propuesta', 'Notas']],
    ]);
    // Every tab of the stage is in exactly one group, and a group drops the tabs without a route.
    expect(tabGroups(presupuestar).flatMap((group) => group.tabs)).toHaveLength(presupuestar.tabs.length);
    const [onlySome] = availableStages(['itemizado', 'flujo'], [presupuestar]);
    expect(tabGroups(onlySome!).map((group) => [group.label, group.tabs.map((tab) => tab.label)])).toEqual([
      ['Itemizado', ['Itemizado']],
      ['Presupuesto', ['Flujo de caja']],
    ]);
    // A stage without groups keeps one tab per group.
    expect(tabGroups(STAGES[0]!).map((group) => group.label)).toEqual(['Hojas', 'Cubicación']);
  });

  it('points each tab to the same path as the paths of the app', () => {
    const byLabel = (label: string) => STAGES.flatMap((stage) => stage.tabs).find((tab) => tab.label === label)!;
    expect(tabPath('p1', byLabel('Hojas'))).toBe(paths.project('p1'));
    expect(tabPath('p1', byLabel('Itemizado'))).toBe(paths.itemizado('p1'));
    expect(tabPath('p1', byLabel('Entregables'))).toBe(paths.entregables('p1'));
    expect(tabPath('p1', byLabel('Pendientes'))).toBe(paths.pendientes('p1'));
    expect(tabPath('p1', byLabel('Versiones'))).toBe(paths.versiones('p1'));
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

describe('the stage of the developer', () => {
  it('is not one of the three stages: it joins only a project in «modo inmobiliaria»', () => {
    expect(STAGES.map((stage) => stage.id)).not.toContain('desarrollar');
    expect(DESARROLLAR_STAGE.label).toBe('Desarrollar');
    // One tab, so the head does not grow: the views are a segmented control inside the screen.
    expect(DESARROLLAR_STAGE.tabs.map((tab) => tab.label)).toEqual(['Cadena de valor']);
    expect(tabPath('p1', DESARROLLAR_STAGE.tabs[0])).toBe(paths.inmobiliaria('p1').replace(/\?.*/, ''));
  });

  it('owns its path, with or without a view', () => {
    const stages = [...STAGES, DESARROLLAR_STAGE];
    expect(stageOfPath(paths.inmobiliaria('p1'), stages)?.id).toBe('desarrollar');
    expect(stageOfPath('/projects/p1/inmobiliaria/', stages)?.id).toBe('desarrollar');
    expect(stageOfPath(paths.inmobiliaria('p1'))).toBeNull();
    expect(availableStages(['', 'inmobiliaria'], stages).map((stage) => stage.id)).toEqual(['medir', 'desarrollar']);
    expect(availableStages([''], stages).map((stage) => stage.id)).toEqual(['medir']);
  });
});

describe('the stages in the head of the project', () => {
  it.each([
    [paths.project(PROJECT_ID), 'Medir', ['Hojas', 'Cubicación']],
    [paths.vista3d(PROJECT_ID), 'Medir', ['Hojas', 'Cubicación']],
    [paths.itemizado(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']],
    [paths.licitacion(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']],
    [paths.presupuesto(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']],
    [paths.materiales(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']],
    [paths.flujo(PROJECT_ID), 'Presupuestar', ['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']],
    [paths.norma(PROJECT_ID), 'Licitar', ['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']],
    [paths.pendientes(PROJECT_ID), 'Licitar', ['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']],
    [paths.versiones(PROJECT_ID), 'Licitar', ['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']],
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

  it('shows Resumen as the first option of the stages control only when its route exists', async () => {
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
    // One control with the stages, Resumen first: a link to its view, not a stage to press.
    expect(stagesGroup()).toContainElement(overview);
    expect(stagesGroup().firstElementChild).toBe(overview);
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

describe('the head of the project', () => {
  it('has the name and the actions in its first row and the navigation in the second', async () => {
    renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });
    const slot = screen.getByTestId('project-actions');
    expect(await within(slot).findByRole('button', { name: 'Descargar' })).toBeInTheDocument();

    const bar = slot.parentElement!;
    expect(bar).toHaveClass('gw-project__bar');
    const nav = screen.getByTestId('project-nav');
    expect([...bar.children]).toContain(screen.getByRole('heading', { level: 1 }).parentElement);
    expect([...bar.children]).toContain(nav);
    // One control (Resumen and the stages), beside it the tabs of the stage, and at the end the filters of the tab.
    expect([...nav.children]).toEqual([stagesGroup(), tabs(), screen.getByTestId('project-filters')]);
  });

  it('places the name, the note and the actions in the first row and the navigation in the second', () => {
    // The declarations of the rule that starts with the selector, after any comment above it.
    const rule = (selector: string, sheet = css) => sheet.split('}').find((block) => block.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`)) ?? '';
    // The head is a PageHeader: the name, the note and the actions on the first line, the navigation across the second.
    expect(rule('.gw-page-header__title', headCss)).toMatch(/grid-row:\s*1;\s*grid-column:\s*1;/);
    expect(rule('.gw-page-header__summary', headCss)).toMatch(/grid-row:\s*1;\s*grid-column:\s*3;/);
    expect(rule('.gw-page-header__actions', headCss)).toMatch(/grid-row:\s*1;\s*grid-column:\s*4;/);
    expect(rule('.gw-page-header__nav', headCss)).toMatch(/grid-column:\s*1 \/ -1;/);
    // The name never collapses: its track is at least as wide as its longest word.
    expect(rule('.gw-page-header', headCss)).toMatch(/grid-template-columns: minmax\(min-content, max-content\)/);
    // The whole name and the whole note: they wrap, nothing visible ends in an ellipsis.
    expect(rule('.gw-page-header h1', headCss)).not.toMatch(/line-clamp|ellipsis/);
    expect(rule('.gw-page-header h1', headCss)).toMatch(/white-space:\s*normal/);
    expect(rule('.gw-page-header__summary', headCss)).not.toMatch(/ellipsis|nowrap/);
    // The row of the name and the row of the navigation keep their height in every tab.
    expect(rule('.gw-project__bar .gw-project__title')).toMatch(/min-height:\s*var\(--size-project-bar\)/);
    expect(rule('.gw-project__bar .gw-project__nav')).toMatch(/min-height:\s*var\(--size-project-bar\)/);
  });
});
