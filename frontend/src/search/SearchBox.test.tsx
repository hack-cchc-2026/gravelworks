import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import type { Project } from '../api/types';
import { paths } from '../app/paths';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { resetTakeoffStore, setArmedCondition, useTakeoffStore } from '../editor/tools/takeoffStore';
import { useToolStore } from '../editor/toolStore';
import { useViewerKeys } from '../editor/useViewerKeys';
import { renderApp } from '../test/utils';
import { SearchBox } from './SearchBox';

// The plan is another feature (Konva); these tests are about the top bar.
vi.mock('../editor/PlanViewer', () => ({ PlanViewer: () => null }));

beforeEach(() => {
  resetConditionsStore();
  resetTakeoffStore();
  useToolStore.getState().setTool('select');
});

const field = () => screen.getByRole('combobox', { name: 'Buscar proyectos, hojas y partidas' });
const results = () => screen.getByRole('listbox', { name: 'Resultados' });
const options = () => within(results()).getAllByRole('option');
/** The live region of the search: always in the page, only its text changes. */
const live = () => field().closest('.gw-search')?.querySelector('[aria-live="polite"]') as HTMLElement;

/** The search alone at `path`, with the editor keys mounted next to it (the plan never loads in jsdom). */
function renderSearch(path: string, client: ApiClient = createMockClient({ seed: true }), extra?: ReactNode) {
  function EditorKeys() {
    useViewerKeys();
    return null;
  }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <SearchBox />
          <EditorKeys />
          {extra}
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { client, user: userEvent.setup() };
}

describe('search of the top bar', () => {
  it('«/» focuses the field from the page, but types normally inside another field', async () => {
    const user = userEvent.setup();
    renderApp(paths.projects());
    await screen.findByRole('list', { name: 'Proyectos' });

    await user.keyboard('/');
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('');

    await user.keyboard('{Escape}');
    expect(field()).not.toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    const name = screen.getByRole('textbox', { name: 'Nombre del proyecto' });
    await user.type(name, 'Obra 1/2');
    expect(name).toHaveValue('Obra 1/2');
    expect(field()).not.toHaveFocus();
  });

  it('finds without accents, groups the results and says when there is nothing', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    await client.createProject('Edificio Ñuñoa Área Técnica');
    renderApp(paths.projects(), { client });

    await user.click(field());
    await user.keyboard('nunoa area');
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(within(results()).getByRole('group', { name: 'Proyectos' })).toHaveTextContent('Edificio Ñuñoa Área Técnica');
    expect(field()).toHaveAttribute('aria-expanded', 'true');

    expect(live()).toHaveTextContent('1 resultado');

    await user.clear(field());
    await user.keyboard('zzz');
    expect(live()).toHaveTextContent('Sin resultados para «zzz»');
    // No empty listbox announced as open.
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-expanded', 'false');
    expect(field()).not.toHaveAttribute('aria-controls');

    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
    expect(field()).not.toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('Enter on a project opens its detail', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.projects());
    await user.click(field());
    await user.keyboard('pudahuel');
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(field()).toHaveAttribute('aria-activedescendant', options()[0].id);
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe(paths.project(MOCK_SEED.projectId));
    expect(field()).toHaveValue('');
  });

  it('inside a project also finds its sheets and its conditions; arrows move, Enter opens the sheet', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.project(MOCK_SEED.projectId));
    await screen.findByRole('list', { name: 'Hojas' });
    await user.click(field());
    await user.keyboard('planta');
    await waitFor(() => expect(within(results()).getByRole('group', { name: 'Hojas' })).toBeInTheDocument());
    expect(options().map((option) => option.textContent)).toEqual(['A-101 Planta general', 'A-102 Planta de techumbre']);

    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[1]));
  });

  it('Enter on a condition opens the first sheet with that condition active', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    const radier = (await client.listConditions(MOCK_SEED.projectId)).find((condition) => condition.name === 'Radier');
    const { router } = renderApp(paths.project(MOCK_SEED.projectId), { client });
    await screen.findByRole('list', { name: 'Hojas' });
    await user.click(field());
    await user.keyboard('radier');
    await waitFor(() => expect(within(results()).getByRole('group', { name: 'Partidas' })).toBeInTheDocument());
    await user.keyboard('{Enter}');

    expect(router.state.location.pathname).toBe(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[0]));
    expect(useConditionsStore.getState().activeConditionId).toBe(radier?.id);
  });

  it('Enter on a condition makes it active without arming a tool', async () => {
    const client = createMockClient({ seed: true });
    const conditions = await client.listConditions(MOCK_SEED.projectId);
    const wall = conditions.find((condition) => condition.name === 'Muro perimetral');
    const lights = conditions.find((condition) => condition.name === 'Luminarias');
    const { router } = renderApp(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[1]), { client });
    await screen.findByRole('list', { name: 'Partidas del proyecto' });
    // Another partida is armed for counting.
    act(() => {
      useConditionsStore.getState().setActiveCondition(lights?.id ?? null);
      setArmedCondition(lights?.id ?? null);
      useToolStore.getState().setTool('count');
    });

    const user = userEvent.setup();
    await user.click(field());
    await user.keyboard('muro');
    await waitFor(() => expect(within(results()).getByRole('group', { name: 'Partidas' })).toBeInTheDocument());
    await user.keyboard('{Enter}');

    // Already in the editor of this project: it stays on this sheet.
    expect(router.state.location.pathname).toBe(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[1]));
    expect(useConditionsStore.getState().activeConditionId).toBe(wall?.id);
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().armedConditionId).toBeNull();
  });
});

describe('search: requests, loading and errors', () => {
  it('asks nothing until the field takes the focus, and then the project, its sheets and its conditions', async () => {
    const client = createMockClient({ seed: true });
    const listProjects = vi.spyOn(client, 'listProjects');
    const listPages = vi.spyOn(client, 'listPages');
    const listConditions = vi.spyOn(client, 'listConditions');
    const { user } = renderSearch(paths.project(MOCK_SEED.projectId), client);
    await act(() => Promise.resolve());
    expect(listProjects).not.toHaveBeenCalled();
    expect(listPages).not.toHaveBeenCalled();
    expect(listConditions).not.toHaveBeenCalled();

    await user.click(field());
    await waitFor(() => expect(listPages).toHaveBeenCalledWith(MOCK_SEED.projectId));
    expect(listConditions).toHaveBeenCalledWith(MOCK_SEED.projectId);
    expect(listProjects).toHaveBeenCalled();
  });

  it('says «Buscando» while the lists are on their way, then the results', async () => {
    const client = createMockClient({ seed: true });
    let answer!: (projects: Project[]) => void;
    vi.spyOn(client, 'listProjects').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user } = renderSearch(paths.projects(), client);
    await user.click(field());
    await user.keyboard('sede');
    expect(live()).toHaveTextContent('Buscando');
    expect(screen.queryByText(/Sin resultados/)).not.toBeInTheDocument();

    await act(async () => answer([{ id: 'p1', name: 'Sede vecinal', created_at: '2026-12-18T00:00:00Z' }]));
    await waitFor(() => expect(options().map((option) => option.textContent)).toEqual(['Sede vecinal']));
    expect(live()).toHaveTextContent('1 resultado');
  });

  it('a failed list shows the message chosen by its code, never the text of the server', async () => {
    const client = createMockClient({ seed: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(client, 'listProjects').mockRejectedValue(new ApiError(0, 'network_error', 'raw text from the server'));
    const { user } = renderSearch(paths.projects(), client);
    await user.click(field());
    await user.keyboard('sede');
    await waitFor(() => expect(live()).toHaveTextContent('No se pudo conectar con el servidor.'));
    expect(screen.queryByText(/raw text/)).not.toBeInTheDocument();
  });
});

describe('search: keys', () => {
  it('«/» is left alone in a textarea, in an editable text and inside a dialog', async () => {
    const extra = (
      <>
        <textarea aria-label="Notas" />
        <div contentEditable="true" suppressContentEditableWarning aria-label="Editable">
          x
        </div>
        <div role="dialog" aria-label="Diálogo">
          <button type="button">Dentro</button>
        </div>
        <button type="button">Fuera</button>
      </>
    );
    const { user } = renderSearch(paths.projects(), undefined, extra);

    await user.click(screen.getByRole('textbox', { name: 'Notas' }));
    await user.keyboard('/');
    expect(screen.getByRole('textbox', { name: 'Notas' })).toHaveValue('/');
    expect(field()).not.toHaveFocus();

    act(() => screen.getByLabelText('Editable').focus());
    await user.keyboard('/');
    expect(field()).not.toHaveFocus();

    act(() => screen.getByRole('button', { name: 'Dentro' }).focus());
    await user.keyboard('/');
    expect(field()).not.toHaveFocus();

    act(() => screen.getByRole('button', { name: 'Fuera' }).focus());
    await user.keyboard('/');
    expect(field()).toHaveFocus();
  });

  it('Escape in the field is the search\'s, not the editor\'s', async () => {
    const { user } = renderSearch(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[0]));
    act(() => useToolStore.getState().setTool('pan'));
    await user.keyboard('/');
    await user.keyboard('muro{Escape}');
    expect(field()).toHaveValue('');
    expect(field()).not.toHaveFocus();
    expect(useToolStore.getState().tool).toBe('pan');

    // Outside the search, Escape is the editor's again.
    await user.keyboard('{Escape}');
    expect(useToolStore.getState().tool).toBe('select');
  });
});
