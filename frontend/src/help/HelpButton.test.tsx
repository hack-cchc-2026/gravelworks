import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { ApiProvider } from '../api/ApiProvider';
import { paths } from '../app/paths';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { useToolStore } from '../editor/toolStore';
import { useViewerKeys } from '../editor/useViewerKeys';
import { renderApp } from '../test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { HelpButton } from './HelpButton';

// The plan is another feature (Konva); these tests are about the top bar.
vi.mock('../editor/PlanViewer', () => ({ PlanViewer: () => null }));

beforeEach(() => {
  resetConditionsStore();
  useToolStore.getState().setTool('select');
});

const [SHEET_WITH_SCALE, SHEET_WITHOUT_SCALE] = MOCK_SEED.pageIds;

const helpButton = () => screen.getByRole('button', { name: 'Cómo leer esta vista' });
const popover = () => screen.getByRole('dialog', { name: 'Cómo leer esta vista' });
const sectionTitles = () => within(popover()).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

async function openHelp() {
  const user = userEvent.setup();
  await user.click(helpButton());
  return user;
}

describe('help of the top bar', () => {
  it('opens and closes from the round button, with aria-expanded', async () => {
    renderApp(paths.projects());
    expect(helpButton()).toHaveAttribute('aria-expanded', 'false');
    const user = await openHelp();
    expect(helpButton()).toHaveAttribute('aria-expanded', 'true');
    expect(sectionTitles()).toEqual(['Proyectos', 'Nuevo proyecto', 'Buscar', 'Trabaja desde Revit o AutoCAD con tu agente']);

    await user.click(within(popover()).getByRole('button', { name: 'Cerrar la ayuda' }));
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
    expect(helpButton()).toHaveFocus();
  });

  it('the projects help shows the MCP configuration in a block to copy', async () => {
    renderApp(paths.projects());
    await openHelp();
    const block = within(popover()).getByLabelText('Configuración: Trabaja desde Revit o AutoCAD con tu agente');
    expect(block.tagName).toBe('PRE');
    expect(block).toHaveTextContent('"gravelworks"');
    expect(block).toHaveTextContent('gravelworks-mcp.mjs');
  });

  it('Escape closes it and gives the focus back to the button', async () => {
    renderApp(paths.projects());
    const user = await openHelp();
    expect(popover()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
    expect(helpButton()).toHaveFocus();
  });

  it('a click outside closes it', async () => {
    renderApp(paths.projects());
    const user = await openHelp();
    await user.click(await screen.findByRole('heading', { level: 1, name: 'Proyectos' }));
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
  });

  it('follows the screen: the project shows the help of its sheets', async () => {
    renderApp(paths.project(MOCK_SEED.projectId));
    await openHelp();
    expect(sectionTitles()).toEqual(['Hojas', 'Subir archivos', 'Escala', 'Exportar']);
  });

  it('follows the screen: the summary of the project explains itself', async () => {
    renderApp(paths.resumen(MOCK_SEED.projectId));
    await openHelp();
    expect(sectionTitles()).toEqual(['Resumen', 'Alertas', 'Buscar']);
  });

  it('in the editor follows the scale of the sheet', async () => {
    renderApp(paths.page(MOCK_SEED.projectId, SHEET_WITHOUT_SCALE));
    await screen.findByRole('list', { name: 'Partidas del proyecto' });
    await openHelp();
    expect(await within(popover()).findByText(/^Sin escala no hay medidas/)).toBeInTheDocument();
    expect(sectionTitles()[0]).toBe('Escala');
  });

  it('in the editor follows the active condition and its kind', async () => {
    const client = createMockClient({ seed: true });
    const conditions = await client.listConditions(MOCK_SEED.projectId);
    const radier = conditions.find((condition) => condition.kind === 'area');
    renderApp(paths.page(MOCK_SEED.projectId, SHEET_WITH_SCALE), { client });
    await screen.findByRole('list', { name: 'Partidas del proyecto' });

    const user = await openHelp();
    expect(within(popover()).getByText(/^Elige la partida en el panel, o con el botón «Medir» de la barra/)).toBeInTheDocument();
    expect(sectionTitles()).toEqual(['Partidas', 'Medir', 'Escala', 'Vista y deshacer']);

    act(() => useConditionsStore.getState().setActiveCondition(radier?.id ?? null));
    expect(await within(popover()).findByText(/cada esquina y cierra en el primer punto o con doble clic/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
    expect(helpButton()).toHaveFocus();
  });

  it('Escape is the editor\'s while the help is closed, and only the help\'s while it is open', async () => {
    // The plan never loads in jsdom, so the editor keys are mounted on their own next to the button.
    function EditorKeys() {
      useViewerKeys();
      return null;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider client={createMockClient({ seed: true })}>
          <MemoryRouter initialEntries={[paths.page(MOCK_SEED.projectId, SHEET_WITH_SCALE)]}>
            <HelpButton />
            <EditorKeys />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();

    // Closed: Escape reaches the editor, which goes back to Seleccionar.
    act(() => useToolStore.getState().setTool('pan'));
    await user.keyboard('{Escape}');
    expect(useToolStore.getState().tool).toBe('select');

    // Open, with the focus in the popover: Escape only closes the help.
    act(() => useToolStore.getState().setTool('pan'));
    await user.click(helpButton());
    expect(popover()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
    expect(useToolStore.getState().tool).toBe('pan');

    // Open, with the focus back on its button: the same.
    await user.click(helpButton());
    act(() => helpButton().focus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cómo leer esta vista' })).not.toBeInTheDocument();
    expect(useToolStore.getState().tool).toBe('pan');
  });
});

describe('«Centro de ayuda»', () => {
  function renderButton(helpUrl?: string) {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider client={createMockClient()}>
          <MemoryRouter initialEntries={['/projects']}>
            <HelpButton helpUrl={helpUrl} />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    );
  }

  it('is a link that opens apart when there is a help address', async () => {
    renderButton('https://ayuda.example/gravelworks');
    await openHelp();
    const link = within(popover()).getByRole('link', { name: 'Centro de ayuda' });
    expect(link).toHaveAttribute('href', 'https://ayuda.example/gravelworks');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('is not shown without a help address', async () => {
    renderButton(undefined);
    await openHelp();
    expect(within(popover()).queryByRole('link', { name: 'Centro de ayuda' })).not.toBeInTheDocument();
  });
});
