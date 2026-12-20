import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../../app/paths';
import { PROJECT_ID, fixtureClient } from '../../itemizado/testData';
import { setPriceStore } from '../../itemizado/prices';
import { DESARROLLAR_STAGE, OVERVIEW_TAB, STAGES, tabPath } from '../../project/stages';
import { renderApp } from '../../test/utils';
import { resetAssistantStore } from '../store';
import { AGENT_NAME, VIEW_ROLES } from '../viewAgent/roles';
import { resetViewAgent, useViewAgentStore } from '../viewAgent/registry';

/** The view each tab of the project registers. A tab that is not here fails the test: it would have no agent. */
const VIEW_OF_SEGMENT: Record<string, { id: string; name: string }> = {
  resumen: { id: 'resumen', name: 'Resumen' },
  '': { id: 'hojas', name: 'Hojas' },
  '3d': { id: 'vista3d', name: '3D' },
  cubicacion: { id: 'cubicacion', name: 'Cubicación' },
  itemizado: { id: 'itemizado', name: 'Itemizado' },
  presupuesto: { id: 'presupuesto', name: 'Presupuesto' },
  propuesta: { id: 'propuesta', name: 'Propuesta' },
  // The unit prices feed the budget: the tab keeps the agent of the propuesta.
  precios: { id: 'propuesta', name: 'Propuesta' },
  materiales: { id: 'materiales', name: 'Materiales' },
  // The supuestos feed the budget and its plazo: the tab keeps the agent of the propuesta.
  supuestos: { id: 'propuesta', name: 'Propuesta' },
  flujo: { id: 'flujo', name: 'Flujo de caja' },
  gastos: { id: 'gastos', name: 'Gastos generales' },
  notas: { id: 'notas', name: 'Notas' },
  gestion: { id: 'gestion', name: 'Gestión' },
  entregables: { id: 'entregables', name: 'Entregables' },
  pendientes: { id: 'pendientes', name: 'Pendientes' },
  versiones: { id: 'versiones', name: 'Versiones' },
  cotizaciones: { id: 'cotizaciones', name: 'Cotizaciones' },
  estructura: { id: 'estructura', name: 'Estructura' },
  revision: { id: 'revision', name: 'Revisión' },
  norma: { id: 'norma', name: 'Norma' },
  inmobiliaria: { id: 'inmobiliaria', name: 'Cadena de valor' },
};

const tabs = [OVERVIEW_TAB, ...STAGES.flatMap((stage) => stage.tabs), ...DESARROLLAR_STAGE.tabs];

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  resetViewAgent();
});

afterEach(() => {
  resetAssistantStore();
  resetViewAgent();
});

describe('the agent of each view of the project', () => {
  it('knows every tab of the head', () => {
    expect(tabs.map((tab) => tab.segment).filter((segment) => !(segment in VIEW_OF_SEGMENT))).toEqual([]);
  });

  it.each(tabs.map((tab) => [tab.label, tab] as const))('registers its context in %s, with 3 to 5 questions', async (_label, tab) => {
    const expected = VIEW_OF_SEGMENT[tab.segment];
    renderApp(tabPath(PROJECT_ID, tab), { client: fixtureClient() });
    await waitFor(() => expect(useViewAgentStore.getState().view?.id).toBe(expected.id), { timeout: 8000 });
    const view = useViewAgentStore.getState().view;
    expect(view?.name).toBe(expected.name);
    expect(view?.title).toBe(AGENT_NAME);
    expect(view?.labels.length).toBeGreaterThanOrEqual(3);
    expect(view?.labels.length).toBeLessThanOrEqual(5);
  });

  it('gives every view of the tabs a specialist of its own, never the fallback by omission', () => {
    const missing = Object.values(VIEW_OF_SEGMENT).map((view) => view.id).filter((id) => !(id in VIEW_ROLES));
    expect(missing).toEqual([]);
  });

  it('registers the editor, and the button is in the top bar', async () => {
    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    await waitFor(() => expect(useViewAgentStore.getState().view?.id).toBe('editor'), { timeout: 8000 });
    expect(useViewAgentStore.getState().view).toMatchObject({ title: 'Agente', heading: 'Te ayudo con esta hoja' });
    expect(await screen.findByTestId('assistant_toggle')).toBeInTheDocument();
  });

  it('puts «Preguntar» in the bar on every tab, and the panel opens with the name of the view', async () => {
    const user = userEvent.setup();
    // Cubicación, Itemizado and Propuesta open the copiloto of the project instead (spec 013, copiloto/).
    renderApp(paths.gastos(PROJECT_ID), { client: fixtureClient() });
    await act(async () => {
      await user.click(await screen.findByTestId('assistant_toggle', {}, { timeout: 8000 }));
    });
    expect(await screen.findByRole('heading', { name: 'Agente' })).toBeInTheDocument();
    expect(screen.getByText('Te ayudo con Gastos generales')).toBeInTheDocument();
  });

  it('answers a question of the view from the data of the project', async () => {
    const user = userEvent.setup();
    renderApp(paths.gastos(PROJECT_ID), { client: fixtureClient() });
    await user.click(await screen.findByTestId('assistant_toggle', {}, { timeout: 8000 }));
    await waitFor(() => expect(useViewAgentStore.getState().view?.id).toBe('gastos'), { timeout: 8000 });
    await user.type(screen.getByRole('textbox', { name: 'Mensaje' }), '¿Cuánto suman los gastos generales?{Enter}');
    const answer = await screen.findByTestId('agent_answer', {}, { timeout: 8000 });
    expect(answer).toHaveTextContent(/gastos generales/i);
  });

  it('changes its questions when the tab changes', async () => {
    const { router } = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await waitFor(() => expect(useViewAgentStore.getState().view?.id).toBe('itemizado'), { timeout: 8000 });
    const before = useViewAgentStore.getState().view?.labels;
    await act(async () => {
      await router.navigate(paths.gestion(PROJECT_ID));
    });
    await waitFor(() => expect(useViewAgentStore.getState().view?.id).toBe('gestion'), { timeout: 8000 });
    expect(useViewAgentStore.getState().view?.labels).not.toEqual(before);
  });
});
