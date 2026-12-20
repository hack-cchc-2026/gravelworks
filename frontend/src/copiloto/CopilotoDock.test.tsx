import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import type { ProjectHistory, ProjectProposal, ProjectTurn } from '../api/copilotoProyecto';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { queryKeys } from '../api/queries';
import { paths } from '../app/paths';
import { resetAssistantStore } from '../assistant/store';
import { useViewAgentStore } from '../assistant/viewAgent/registry';
import { renderApp } from '../test/utils';
import { openCopiloto, resetCopilotoUi } from './context';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };

beforeEach(() => {
  localStorage.clear();
  resetAssistantStore();
  resetCopilotoUi();
});

/** The mock client with spies on the copiloto of the project and on the writes of the cubicación. */
function spied(base: ApiClient = createMockClient({ seed: true })) {
  const copilotoProyecto = {
    history: vi.fn(base.copilotoProyecto.history),
    send: vi.fn(base.copilotoProyecto.send),
    dismiss: vi.fn(base.copilotoProyecto.dismiss),
    confirm: vi.fn(base.copilotoProyecto.confirm),
    reset: vi.fn(base.copilotoProyecto.reset),
  };
  const cubicacion = { ...base.cubicacion, createFeedback: vi.fn(base.cubicacion.createFeedback) };
  return { ...base, copilotoProyecto, cubicacion };
}

async function openDock(client: ApiClient, path = paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID), focus: 'cubicacion' | 'estudio' = 'cubicacion') {
  const view = renderApp(path, { client });
  act(() => openCopiloto(focus));
  const panel = await screen.findByRole('region', { name: 'Copiloto' }, LONG);
  return { ...view, panel };
}

const box = (panel: HTMLElement) => within(panel).getByRole('textbox', { name: 'Mensaje al copiloto' });

async function ask(panel: HTMLElement, text: string) {
  const user = userEvent.setup();
  await act(async () => {
    await user.type(box(panel), `${text}{Enter}`);
  });
}

const click = (element: HTMLElement) => act(() => userEvent.setup().click(element));

function turn(fields: Partial<ProjectTurn>): ProjectTurn {
  return {
    message_id: 'm1',
    user_text: 'Hola',
    status: 'completed',
    text: 'Respuesta',
    proposals: [],
    afinar: null,
    evidence_links: [],
    usage: { cost_usd: 0.01, spent_usd: 0.01, cap_usd: 1 },
    created_at: '2026-12-20T00:00:00Z',
    context: { view: 'propuesta', revision_id: null },
    ...fields,
  };
}

function serverProposal(fields: Partial<ProjectProposal> = {}): ProjectProposal {
  return {
    proposal_id: 'pr1',
    kind: 'presupuesto_actualizar',
    status: 'pending',
    summary: 'Actualizar el presupuesto',
    confirm_via: 'server',
    target: { type: 'budget', id: 'b1', label: 'Presupuesto de trabajo' },
    changes: [{ label: '1.2 · cantidad', before: '164 ml', after: '166 ml' }],
    budget_preview: { currency: 'CLP', total_before: '100', total_after: '110', blockers_after: [] },
    feedback: null,
    refine: null,
    result_id: null,
    result: null,
    confirmed_by: null,
    confirmed_at: null,
    ...fields,
  };
}

function withHistory(client: ReturnType<typeof spied>, turns: ProjectTurn[]) {
  const history: ProjectHistory = { conversation_id: 'c1', turns };
  client.copilotoProyecto.history.mockResolvedValue(history);
  return client;
}

describe('Copiloto in the side panel', () => {
  it('names the context of a revision with a chip, and switches to the study of that revision', async () => {
    const client = spied();
    const { panel } = await openDock(client);
    const group = await within(panel).findByRole('group', { name: 'Contexto del copiloto' }, LONG);
    const revision = await within(group).findByRole('button', { name: /^Cubicación · Revisión \d+$/ }, LONG);
    expect(revision).toHaveAttribute('aria-pressed', 'true');
    await click(within(group).getByRole('button', { name: 'Estudio' }));
    expect(within(group).getByRole('button', { name: 'Estudio' })).toHaveAttribute('aria-pressed', 'true');

    await ask(panel, '¿Qué falta?');
    await waitFor(() => expect(client.copilotoProyecto.send).toHaveBeenCalled());
    expect(client.copilotoProyecto.send.mock.calls[0][1].context).toEqual({ view: 'estudio', revision_id: SEEDED_REVISION_ID });
  });

  it('shows «Propuesta» in the Propuesta view and sends that context', async () => {
    const client = spied();
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    expect(within(panel).getByTestId('copiloto-context')).toHaveTextContent('Propuesta');
    await ask(panel, 'Volver a presupuestar');
    await waitFor(() => expect(client.copilotoProyecto.send.mock.calls[0]?.[1].context).toEqual({ view: 'propuesta' }));
    expect(await within(panel).findByRole('article', { name: 'Propuesta: Adoptar en el estudio' }, LONG)).toBeInTheDocument();
  });

  it('talks about the study in the itemizado, with the questions of that view as suggestions', async () => {
    const client = spied();
    const { panel } = await openDock(client, paths.itemizado(PROJECT));
    expect(within(panel).getByTestId('copiloto-context')).toHaveTextContent('Estudio');
    const prompts = await within(panel).findByRole('list', { name: 'Preguntas rápidas' }, LONG);
    const labels = useViewAgentStore.getState().view?.labels ?? [];
    expect(labels.length).toBeGreaterThan(0);
    expect(within(prompts).getAllByRole('button').map((button) => button.textContent)).toEqual(labels);
    await ask(panel, 'Volver a presupuestar');
    await waitFor(() => expect(client.copilotoProyecto.send.mock.calls[0]?.[1].context).toEqual({ view: 'estudio' }));
    expect(await within(panel).findByRole('article', { name: 'Propuesta: Adoptar en el estudio' }, LONG)).toBeInTheDocument();
  });

  it('opens on the old agent in the other views of the project', async () => {
    renderApp(paths.materiales(PROJECT), { client: spied() });
    act(() => openCopiloto('cubicacion'));
    expect(await screen.findByRole('heading', { name: 'Agente' }, LONG)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Copiloto' })).toBeNull();
  });

  it('loading, then an empty conversation with quick prompts that send', async () => {
    const client = spied();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = client.copilotoProyecto.history.getMockImplementation()!;
    client.copilotoProyecto.history.mockImplementationOnce(async (...args) => {
      await gate;
      return real(...args);
    });
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    expect(within(panel).getByText('Cargando la conversación')).toBeInTheDocument();
    await act(async () => release());
    expect(await within(panel).findByRole('heading', { name: '¿En qué te ayudo?' }, LONG)).toBeInTheDocument();
    const prompts = within(panel).getByRole('list', { name: 'Preguntas rápidas' });
    await click(within(prompts).getAllByRole('button')[0]);
    await waitFor(() => expect(client.copilotoProyecto.send).toHaveBeenCalledTimes(1));
  });

  it('a history that does not load shows the message by code and retries', async () => {
    const client = spied();
    client.copilotoProyecto.history.mockRejectedValueOnce(new ApiError(503, 'copiloto_unavailable', 'raw server text'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    const alert = await within(panel).findByRole('alert', {}, LONG);
    expect(alert).not.toHaveTextContent('raw server text');
    await click(within(alert).getByRole('button', { name: /Reintentar/ }));
    expect(await within(panel).findByRole('heading', { name: '¿En qué te ayudo?' }, LONG)).toBeInTheDocument();
  });

  it('Enter sends, Shift+Enter does not; the box empties after the answer', async () => {
    const client = spied();
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    await within(panel).findByRole('heading', { name: '¿En qué te ayudo?' }, LONG);
    const user = userEvent.setup();
    await act(async () => {
      await user.type(box(panel), 'Hola{Shift>}{Enter}{/Shift}');
    });
    expect(client.copilotoProyecto.send).not.toHaveBeenCalled();
    await act(async () => {
      await user.type(box(panel), '{Enter}');
    });
    await waitFor(() => expect(client.copilotoProyecto.send).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(box(panel)).toHaveValue(''));
  });

  it('the box empties as soon as the message goes, not when the answer arrives', async () => {
    const client = spied();
    let release: () => void = () => {};
    const send = client.copilotoProyecto.send.getMockImplementation()!;
    client.copilotoProyecto.send.mockImplementation(
      (...args) => new Promise((resolve) => { release = () => resolve(send(...args)); }),
    );
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    await within(panel).findByRole('heading', { name: '¿En qué te ayudo?' }, LONG);
    const user = userEvent.setup();
    await act(async () => {
      await user.type(box(panel), 'Hola{Enter}');
    });
    await waitFor(() => expect(client.copilotoProyecto.send).toHaveBeenCalledTimes(1));
    expect(box(panel)).toHaveValue('');
    await act(async () => release());
  });

  it('puts the text back in the box when the message could not be sent', async () => {
    const client = spied();
    client.copilotoProyecto.send.mockRejectedValue(new ApiError(503, 'copiloto_unavailable', 'raw'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    await within(panel).findByRole('heading', { name: '¿En qué te ayudo?' }, LONG);
    const user = userEvent.setup();
    await act(async () => {
      await user.type(box(panel), 'Hola{Enter}');
    });
    await waitFor(() => expect(box(panel)).toHaveValue('Hola'));
  });

  it('renders the text of the model as plain text, without the bold marks', async () => {
    const client = withHistory(spied(), [turn({ text: '**negrita** [enlace](https://example.com) ![x](https://example.com/x.png)' })]);
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    expect(await within(panel).findByText('negrita [enlace](https://example.com) ![x](https://example.com/x.png)', {}, LONG)).toBeInTheDocument();
    expect(within(panel).queryByRole('img')).toBeNull();
    expect(within(panel).queryByRole('link', { name: 'enlace' })).toBeNull();
  });

  it('confirms a server proposal with the name of the reviewer, saves it and refreshes the study', async () => {
    const client = spied();
    const { panel, queryClient } = await openDock(client, paths.propuesta(PROJECT));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await ask(panel, 'Volver a presupuestar');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Adoptar en el estudio' }, LONG);
    await click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(client.copilotoProyecto.confirm).not.toHaveBeenCalled();
    await act(async () => {
      await userEvent.setup().type(within(card).getByRole('textbox', { name: 'Tu nombre (se guarda como revisor)' }), 'Ana');
    });
    await click(within(card).getByRole('button', { name: /Confirmar/ }));
    await waitFor(() => expect(client.copilotoProyecto.confirm).toHaveBeenCalledWith(PROJECT, expect.any(String), { reviewer: 'Ana' }));
    expect(await within(card).findByText('Revisor: Ana', {}, LONG)).toBeInTheDocument();
    expect(localStorage.getItem('gw-study-reviewer')).toBe('Ana');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.study(PROJECT) });
  });

  it('confirms a browser proposal in the browser with the proposal as idempotency key', async () => {
    const client = spied();
    const { panel } = await openDock(client);
    await ask(panel, 'el 1.2 son 166 ml');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    expect(within(card).queryByRole('textbox')).toBeNull();
    await click(within(card).getByRole('button', { name: /Confirmar/ }));
    await waitFor(() => expect(client.cubicacion.createFeedback).toHaveBeenCalledTimes(1));
    const [project, revision, , key] = client.cubicacion.createFeedback.mock.calls[0];
    expect([project, revision]).toEqual([PROJECT, SEEDED_REVISION_ID]);
    const sent = (await client.copilotoProyecto.history(PROJECT)).turns[0].proposals[0];
    expect(key).toBe(sent.proposal_id);
    expect(client.copilotoProyecto.confirm).not.toHaveBeenCalled();
    expect(await within(card).findByText('Confirmada', {}, LONG)).toBeInTheDocument();
  });

  it('does not write a browser proposal of another revision', async () => {
    const proposal = serverProposal({ kind: 'feedback', confirm_via: 'browser', target: null, changes: [], budget_preview: null, feedback: { target: { type: 'item', id: '1.2' }, action: 'mark_correct', rationale: 'ok' } as never });
    const client = withHistory(spied(), [turn({ context: { view: 'cubicacion', revision_id: 'other-revision' }, proposals: [proposal] })]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { panel } = await openDock(client);
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    await click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(await within(card).findByRole('alert', {}, LONG)).toHaveTextContent('Esta propuesta no corresponde a la revisión abierta. No se guardó nada.');
    expect(client.cubicacion.createFeedback).not.toHaveBeenCalled();
  });

  it('a stale proposal says it changed meanwhile, by code', async () => {
    const client = withHistory(spied(), [turn({ proposals: [serverProposal()] })]);
    client.copilotoProyecto.confirm.mockRejectedValue(new ApiError(409, 'stale_version', 'raw', { proposal_id: 'pr1', current_version: 3 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem('gw-study-reviewer', 'Ana');
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Actualizar presupuesto' }, LONG);
    await click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(await within(card).findByRole('alert', {}, LONG)).toHaveTextContent('Cambió mientras tanto; pídele una propuesta nueva.');
  });

  it('dismisses a proposal', async () => {
    const client = spied();
    const { panel } = await openDock(client, paths.propuesta(PROJECT));
    await ask(panel, 'Volver a presupuestar');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Adoptar en el estudio' }, LONG);
    await click(within(card).getByRole('button', { name: 'Descartar' }));
    expect(await within(card).findByText('Descartada', {}, LONG)).toBeInTheDocument();
    expect(client.copilotoProyecto.dismiss).toHaveBeenCalledTimes(1);
  });

  it('the revision view offers a compact button that opens the copiloto', async () => {
    renderApp(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID), { client: spied() });
    await click(await screen.findByRole('button', { name: 'Preguntar al copiloto' }, LONG));
    expect(await screen.findByRole('region', { name: 'Copiloto' }, LONG)).toBeVisible();
  });
});
