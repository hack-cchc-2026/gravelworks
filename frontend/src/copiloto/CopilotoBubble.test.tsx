import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectProposal, ProjectTurn } from '../api/copilotoProyecto';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { resetAssistantStore, useAssistantStore } from '../assistant/store';
import { renderApp } from '../test/utils';
import { HINT_SEEN_KEY } from './CopilotoBubble';
import { resetCopilotoUi } from './context';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };
const HINT = 'Pregúntame qué falta para presupuestar';

beforeEach(() => {
  localStorage.clear();
  resetAssistantStore();
  resetCopilotoUi();
});

const click = (element: HTMLElement) => act(() => userEvent.setup().click(element));
const bubble = () => screen.findByTestId('copiloto_bubble', {}, LONG);

function proposal(id: string, status: ProjectProposal['status']): ProjectProposal {
  return {
    proposal_id: id,
    kind: 'estudio_adoptar',
    status,
    summary: 'Adoptar',
    confirm_via: 'server',
    target: null,
    changes: [{ label: 'Cantidad', before: '1', after: '2' }],
    budget_preview: null,
    feedback: null,
    refine: null,
    result_id: null,
    result: null,
    confirmed_by: null,
    confirmed_at: null,
  };
}

function turn(id: string, proposals: ProjectProposal[]): ProjectTurn {
  return {
    message_id: id,
    user_text: 'Hola',
    status: 'completed',
    text: 'Respuesta',
    proposals,
    afinar: null,
    evidence_links: [],
    usage: { cost_usd: 0, spent_usd: 0, cap_usd: 1 },
    created_at: '2026-12-20T00:00:00Z',
    context: { view: 'propuesta', revision_id: null },
  };
}

describe('the floating copiloto button', () => {
  it('opens the side panel and hides while it is open', async () => {
    renderApp(paths.propuesta(PROJECT));
    const button = await bubble();
    expect(button).toHaveAccessibleName('Abrir el copiloto');
    expect(button).toHaveTextContent('Copiloto');
    await click(button);
    expect(useAssistantStore.getState().isOpen).toBe(true);
    expect(await screen.findByRole('region', { name: 'Copiloto' }, LONG)).toBeVisible();
    expect(screen.queryByTestId('copiloto_bubble')).toBeNull();
    act(() => useAssistantStore.getState().close());
    expect(await bubble()).toBeInTheDocument();
  });

  it('shows the hint only the first time: closed with its X, it does not come back', async () => {
    const first = renderApp(paths.itemizado(PROJECT));
    const note = await screen.findByRole('note', {}, LONG);
    expect(note).toHaveTextContent(HINT);
    expect(await bubble()).toHaveAccessibleDescription(HINT);
    await click(within(note).getByRole('button', { name: 'Cerrar el aviso' }));
    expect(screen.queryByText(HINT)).toBeNull();
    expect(localStorage.getItem(HINT_SEEN_KEY)).toBe('1');
    first.unmount();

    renderApp(paths.itemizado(PROJECT));
    await bubble();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('Escape closes the hint, and opening the panel counts as seen', async () => {
    const first = renderApp(paths.propuesta(PROJECT));
    await screen.findByText(HINT, {}, LONG);
    await act(() => userEvent.setup().keyboard('{Escape}'));
    expect(screen.queryByText(HINT)).toBeNull();
    first.unmount();

    localStorage.clear();
    renderApp(paths.propuesta(PROJECT));
    await screen.findByText(HINT, {}, LONG);
    act(() => useAssistantStore.getState().open());
    expect(localStorage.getItem(HINT_SEEN_KEY)).toBe('1');
    act(() => useAssistantStore.getState().close());
    await bubble();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('counts the proposals that wait in the conversation of the project', async () => {
    const client = createMockClient({ seed: true });
    vi.spyOn(client.copilotoProyecto, 'history').mockResolvedValue({
      conversation_id: 'c1',
      turns: [turn('m1', [proposal('a', 'pending'), proposal('b', 'confirmed')]), turn('m2', [proposal('c', 'pending'), proposal('d', 'dismissed')])],
    });
    renderApp(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID), { client });
    await waitFor(async () => expect(await screen.findByTestId('copiloto_pending')).toHaveTextContent('2'), LONG);
    expect(await bubble()).toHaveAccessibleName('Abrir el copiloto (2 propuestas pendientes)');
    // The panel and the button share one query: no request of its own.
    expect(client.copilotoProyecto.history).toHaveBeenCalledTimes(1);
  });

  it('shows no count without pending proposals', async () => {
    renderApp(paths.propuesta(PROJECT));
    await bubble();
    expect(screen.queryByTestId('copiloto_pending')).toBeNull();
  });

  it('is not in the views without copiloto', async () => {
    renderApp(paths.gastos(PROJECT));
    await screen.findByTestId('assistant_toggle', {}, LONG);
    expect(screen.queryByTestId('copiloto_bubble')).toBeNull();
  });
});
