import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectProposal, ProjectTurn } from '../api/copilotoProyecto';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { resetCopilotoUi } from '../copiloto/context';
import { renderApp } from '../test/utils';
import { resetAssistantStore, useAssistantStore } from './store';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };

beforeEach(() => {
  localStorage.clear();
  resetAssistantStore();
  resetCopilotoUi();
});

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

/** Every control whose name invites to ask the assistant or the copiloto. */
const waysIn = () => screen.queryAllByRole('button', { name: /pregunt|copiloto/i });

describe('one way in to the copiloto (INI-108)', () => {
  it('a view with copiloto offers only «Preguntar» in the top bar, and it opens the copiloto', async () => {
    renderApp(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID));
    const ask = await screen.findByTestId('assistant_toggle', {}, LONG);
    await screen.findByRole('heading', { name: /Revisión/ }, LONG);
    expect(waysIn()).toEqual([ask]);
    expect(screen.queryByTestId('copiloto_bubble')).toBeNull();
    await act(() => userEvent.setup().click(ask));
    expect(useAssistantStore.getState().isOpen).toBe(true);
    expect(await screen.findByRole('region', { name: 'Copiloto' }, LONG)).toBeVisible();
  });

  it('«Preguntar» counts the proposals that wait in the conversation of the project', async () => {
    const client = createMockClient({ seed: true });
    vi.spyOn(client.copilotoProyecto, 'history').mockResolvedValue({
      conversation_id: 'c1',
      turns: [turn('m1', [proposal('a', 'pending'), proposal('b', 'confirmed')]), turn('m2', [proposal('c', 'pending'), proposal('d', 'dismissed')])],
    });
    renderApp(paths.propuesta(PROJECT), { client });
    await waitFor(async () => expect(await screen.findByTestId('copiloto_pending')).toHaveTextContent('2'), LONG);
    expect(screen.getByTestId('assistant_toggle')).toHaveAccessibleName('Preguntar (2 propuestas pendientes)');
  });

  it('shows no count without pending proposals, nor in the views without copiloto', async () => {
    const first = renderApp(paths.propuesta(PROJECT));
    expect(await screen.findByTestId('assistant_toggle', {}, LONG)).toHaveAccessibleName('Preguntar');
    expect(screen.queryByTestId('copiloto_pending')).toBeNull();
    first.unmount();
    renderApp(paths.gastos(PROJECT));
    expect(await screen.findByTestId('assistant_toggle', {}, LONG)).toHaveAccessibleName('Preguntar');
    expect(screen.queryByTestId('copiloto_pending')).toBeNull();
  });
});
