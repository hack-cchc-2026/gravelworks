import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import type { CopilotoHistory, CopilotoProposal, CopilotoTurn } from '../api/copiloto';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };

beforeEach(() => {
  localStorage.clear();
});

/** The mock client with spies on the copiloto and on the writes of the cubicación. */
function spied(base: ApiClient = createMockClient({ seed: true })) {
  const copiloto = {
    history: vi.fn(base.copiloto.history),
    send: vi.fn(base.copiloto.send),
    dismiss: vi.fn(base.copiloto.dismiss),
    reset: vi.fn(base.copiloto.reset),
  };
  const cubicacion = {
    ...base.cubicacion,
    createFeedback: vi.fn(base.cubicacion.createFeedback),
    createRevision: vi.fn(base.cubicacion.createRevision),
    editRevision: vi.fn(base.cubicacion.editRevision),
  };
  return { ...base, copiloto, cubicacion };
}

async function openPanel(client: ApiClient, revisionId = SEEDED_REVISION_ID) {
  const view = renderApp(paths.cubicacionRevision(PROJECT, revisionId), { client });
  const panel = await screen.findByRole('region', { name: 'Copiloto' }, LONG);
  return { ...view, panel };
}

async function ask(panel: HTMLElement, text: string) {
  const user = userEvent.setup();
  await act(async () => {
    await user.type(within(panel).getByRole('textbox', { name: 'Mensaje al copiloto' }), text);
    await user.click(within(panel).getByRole('button', { name: /Enviar/ }));
  });
}

const click = (element: HTMLElement) => act(() => userEvent.setup().click(element));

function turn(fields: Partial<CopilotoTurn>): CopilotoTurn {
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
    ...fields,
  };
}

function proposal(fields: Partial<CopilotoProposal>): CopilotoProposal {
  return { proposal_id: 'p1', kind: 'feedback', status: 'pending', summary: 'Resumen', feedback: null, refine: null, result_id: null, ...fields };
}

function withHistory(client: ReturnType<typeof spied>, turns: CopilotoTurn[]) {
  const history: CopilotoHistory = { conversation_id: 'c1', turns };
  client.copiloto.history.mockResolvedValue(history);
  return client;
}

describe('Copiloto de cubicación', () => {
  it('sends a typed message, shows «Pensando» with the send disabled, then the answer', async () => {
    const client = spied();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const realSend = client.copiloto.send.getMockImplementation()!;
    client.copiloto.send.mockImplementation(async (...args) => {
      await gate;
      return realSend(...args);
    });
    const { panel } = await openPanel(client);
    await ask(panel, '¿Cómo va?');

    const button = within(panel).getByRole('button', { name: 'Pensando' });
    expect(button).toBeDisabled();
    expect(within(panel).getByRole('status')).toHaveTextContent('Pensando');
    await act(async () => release());

    expect(await within(panel).findByText(/17 medidas/, {}, LONG)).toBeInTheDocument();
    expect(client.copiloto.send).toHaveBeenCalledWith(PROJECT, SEEDED_REVISION_ID, expect.objectContaining({ content: '¿Cómo va?', via: 'texto' }));
    expect(within(panel).getByRole('textbox', { name: 'Mensaje al copiloto' })).toHaveValue('');
  });

  it('a button of afinar sends its text, marked as afinar, with a new message id', async () => {
    const client = spied();
    const { panel } = await openPanel(client);
    await ask(panel, '¿Cómo va?');
    await click(await within(panel).findByRole('button', { name: '¿De dónde sale el 1.2?' }, LONG));

    expect(await within(panel).findByText(/2\*\(40\+1680\/40\)/, {}, LONG)).toBeInTheDocument();
    const [first, second] = client.copiloto.send.mock.calls.map(([, , input]) => input);
    expect(second).toMatchObject({ content: '¿De dónde sale el 1.2?', via: 'afinar' });
    expect(second.message_id).not.toBe(first.message_id);
    // The evidence of 1.2 has no sheet in the simulation: it is cited, not linked.
    expect(within(within(panel).getByRole('list', { name: 'Evidencia citada' })).queryByRole('link')).not.toBeInTheDocument();
  });

  it('«Confirmar» saves the feedback with the proposal id as Idempotency-Key, and the correction shows up', async () => {
    const client = spied();
    const { panel } = await openPanel(client);
    await ask(panel, 'El 1.2 son 166 ml');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    expect(card).toHaveTextContent('Partida 1.2 · corregir cantidad: 164 ml → 166 ml');
    expect(card).toHaveTextContent('Motivo que se guarda a tu nombre: El 1.2 son 166 ml');
    const sent = (await client.copiloto.send.mock.results[0].value) as CopilotoTurn;
    const proposalId = sent.proposals[0].proposal_id;

    await click(within(card).getByRole('button', { name: 'Confirmar' }));

    expect(client.cubicacion.createFeedback).toHaveBeenCalledWith(
      PROJECT,
      SEEDED_REVISION_ID,
      expect.objectContaining({ action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'ml', target: { type: 'item', id: '1.2' } }),
      proposalId,
    );
    expect(await within(card).findByText('Confirmada', {}, LONG)).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Confirmar' })).not.toBeInTheDocument();
    // The feedback of the revision was asked again: the card of corrections lists it.
    expect(await screen.findByRole('region', { name: 'Correcciones de la revisión' }, LONG)).toHaveTextContent('1.2');
  });

  it('a confirmed refinement asks for the child with the body of the server and opens it', async () => {
    const client = spied();
    const { panel, router } = await openPanel(client);
    await ask(panel, 'El 1.2 son 166 ml');
    await click(within(await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG)).getByRole('button', { name: 'Confirmar' }));
    await within(panel).findByText('Confirmada', {}, LONG);

    await ask(panel, 'Refina la revisión');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Revisión nueva' }, LONG);
    const refine = ((await client.copiloto.send.mock.results[1].value) as CopilotoTurn).proposals[0];
    await click(within(card).getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(client.cubicacion.createRevision).toHaveBeenCalledWith(PROJECT, refine.refine, refine.proposal_id));
    const child = await client.cubicacion.createRevision.mock.results[0].value;
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.cubicacionRevision(PROJECT, child.id)));
  });

  it('a confirmed edition creates the draft with the proposal id as key and opens it', async () => {
    const client = spied();
    const { panel, router } = await openPanel(client);
    await ask(panel, 'Quiero editar a mano');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Edición a mano' }, LONG);
    const edit = ((await client.copiloto.send.mock.results[0].value) as CopilotoTurn).proposals[0];
    await click(within(card).getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(client.cubicacion.editRevision).toHaveBeenCalledWith(PROJECT, SEEDED_REVISION_ID, edit.proposal_id));
    const draft = await client.cubicacion.editRevision.mock.results[0].value;
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.cubicacionRevision(PROJECT, draft.id)));
  });

  it('«Descartar» calls dismiss and the proposal reads dismissed', async () => {
    const client = spied();
    const { panel } = await openPanel(client);
    await ask(panel, 'El 1.2 son 166 ml');
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    const proposalId = ((await client.copiloto.send.mock.results[0].value) as CopilotoTurn).proposals[0].proposal_id;
    await click(within(card).getByRole('button', { name: 'Descartar' }));

    expect(client.copiloto.dismiss).toHaveBeenCalledWith(PROJECT, SEEDED_REVISION_ID, proposalId);
    expect(await within(card).findByText('Descartada', {}, LONG)).toBeInTheDocument();
    expect(client.cubicacion.createFeedback).not.toHaveBeenCalled();
  });

  it.each([
    ['copilot_busy', 409, 'El copiloto todavía está respondiendo en esta revisión. Espera un momento y vuelve a enviar.'],
    ['copiloto_unavailable', 503, 'El copiloto no está disponible en este ambiente. Puedes seguir revisando la tabla y corregir a mano.'],
  ])('shows its own message for %s, never the text of the server, and keeps what was typed', async (code, status, message) => {
    const client = spied();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    client.copiloto.send.mockRejectedValue(new ApiError(status, code, 'raw server text'));
    const { panel } = await openPanel(client);
    await ask(panel, '¿Cómo va?');

    expect(await within(panel).findByRole('alert', {}, LONG)).toHaveTextContent(message);
    expect(panel).not.toHaveTextContent('raw server text');
    expect(within(panel).getByRole('textbox', { name: 'Mensaje al copiloto' })).toHaveValue('¿Cómo va?');
  });

  it('retries a failed send with the same message id', async () => {
    const client = spied();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    client.copiloto.send.mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    const { panel } = await openPanel(client);
    await ask(panel, '¿Cómo va?');
    await within(panel).findByRole('alert', {}, LONG);
    await click(within(panel).getByRole('button', { name: /Enviar/ }));

    expect(await within(panel).findByText(/17 medidas/, {}, LONG)).toBeInTheDocument();
    const [first, second] = client.copiloto.send.mock.calls.map(([, , input]) => input.message_id);
    expect(second).toBe(first);
  });

  it('shows the text of the model as plain text, and links only the evidence the server sent', async () => {
    const client = withHistory(spied(), [
      turn({
        text: 'Mira **esto** [aquí](https://example.com) <img src=x>',
        evidence_links: [
          { evidence_id: 'e1', page_id: 'pg1', label: 'ARQ-01 p. 1' },
          { evidence_id: 'e2', page_id: null, label: 'memoria.pdf p. 1' },
        ],
      }),
    ]);
    const { panel } = await openPanel(client);

    expect(await within(panel).findByText('Mira **esto** [aquí](https://example.com) <img src=x>', {}, LONG)).toBeInTheDocument();
    expect(panel.querySelector('img')).toBeNull();
    const links = within(panel).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName('Abrir hoja: ARQ-01 p. 1');
    expect(links[0]).toHaveAttribute('href', paths.page(PROJECT, 'pg1'));
    expect(within(panel).getByText('memoria.pdf p. 1')).toBeInTheDocument();
  });

  it('an expired proposal reads «Ya no aplica» and cannot be confirmed', async () => {
    const client = withHistory(spied(), [turn({ proposals: [proposal({ status: 'expired', summary: 'Partida 1.2 · 164 ml → 166 ml' })] })]);
    const { panel } = await openPanel(client);
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    expect(card).toHaveTextContent('Ya no aplica');
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  it('on a draft: warns where the figures come from, hides refine and edit proposals, and links evidence into the draft editor', async () => {
    const base = createMockClient({ seed: true });
    const draft = await base.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'draft-key');
    const client = withHistory(spied(base), [
      turn({
        evidence_links: [{ evidence_id: 'e1', page_id: 'pg1', label: 'ARQ-01 p. 1' }],
        proposals: [
          proposal({ proposal_id: 'p1', kind: 'feedback', summary: 'Partida 1.2 · 164 ml → 166 ml' }),
          proposal({ proposal_id: 'p2', kind: 'refine', summary: 'Pedir una revisión nueva' }),
          proposal({ proposal_id: 'p3', kind: 'edit', summary: 'Editar a mano' }),
        ],
      }),
    ]);
    const { panel } = await openPanel(client, draft.id);

    expect(within(panel).getByRole('note')).toHaveTextContent('Las cifras son de la revisión madre; lo que edites en planos se ve al cerrar.');
    expect(await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG)).toBeInTheDocument();
    expect(within(panel).queryByRole('article', { name: 'Propuesta: Revisión nueva' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('article', { name: 'Propuesta: Edición a mano' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Abrir hoja: ARQ-01 p. 1' })).toHaveAttribute('href', paths.pageEdicion(PROJECT, 'pg1', draft.id));
  });

  describe('before writing', () => {
    const feedback = { target: { type: 'item' as const, id: '1.2' }, action: 'edit_quantity' as const, corrected_quantity: 166, corrected_unit: 'ml', rationale: 'Predio 35 × 48' };

    /** A history the test can change between the render and the click on «Confirmar». */
    function live(client: ReturnType<typeof spied>, turns: CopilotoTurn[]) {
      const state = { turns };
      client.copiloto.history.mockImplementation(async () => structuredClone({ conversation_id: 'c1', turns: state.turns }));
      return state;
    }

    it('the card shows what is sent, read from the payload and not from the summary', async () => {
      const client = withHistory(spied(), [
        turn({
          proposals: [
            proposal({ proposal_id: 'p1', summary: 'Título del servidor', feedback }),
            proposal({ proposal_id: 'p2', kind: 'refine', summary: 'Otro título', refine: { based_on_revision_id: SEEDED_REVISION_ID, feedback_ids: ['f1', 'f2'] } }),
            proposal({ proposal_id: 'p3', kind: 'edit', summary: 'Tercer título' }),
          ],
        }),
      ]);
      const { panel } = await openPanel(client);
      const fb = (await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG)).querySelector('dl')!;
      expect(fb).toHaveTextContent('Partida1.2');
      expect(fb).toHaveTextContent('AcciónCorregir cantidad');
      expect(fb).toHaveTextContent('Cantidad corregida166 ml');
      expect(within(panel).getByRole('article', { name: 'Propuesta: Revisión nueva' })).toHaveTextContent('Incluye 2 correcciones');
      expect(within(panel).getByRole('article', { name: 'Propuesta: Edición a mano' })).toHaveTextContent('Crear revisión editable');
    });

    it('a proposal without its payload cannot be confirmed', async () => {
      const client = withHistory(spied(), [turn({ proposals: [proposal({ feedback: null })] })]);
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
      expect(within(card).getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    });

    it('asks the conversation again and writes nothing if the proposal is no longer pending', async () => {
      const client = spied();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const state = live(client, [turn({ proposals: [proposal({ feedback })] })]);
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
      state.turns = [turn({ proposals: [proposal({ feedback, status: 'dismissed' })] })];
      await click(within(card).getByRole('button', { name: 'Confirmar' }));

      expect(await within(panel).findByText('Esta propuesta ya no aplica; pídele al copiloto una nueva.', {}, LONG)).toBeInTheDocument();
      expect(client.cubicacion.createFeedback).not.toHaveBeenCalled();
    });

    it('writes nothing if the proposal is not in the conversation of the open revision, or its payload changed', async () => {
      const client = spied();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const state = live(client, [turn({ proposals: [proposal({ feedback })] })]);
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
      state.turns = [];
      await click(within(card).getByRole('button', { name: 'Confirmar' }));
      expect(await within(panel).findByRole('alert', {}, LONG)).toHaveTextContent('Esta propuesta no corresponde a la revisión abierta. No se guardó nada.');
      expect(client.cubicacion.createFeedback).not.toHaveBeenCalled();
    });

    it('writes nothing if the payload changed since it was shown, and then shows the current one', async () => {
      const client = spied();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const state = live(client, [turn({ proposals: [proposal({ feedback })] })]);
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
      state.turns = [turn({ proposals: [proposal({ feedback: { ...feedback, corrected_quantity: 999 } })] })];
      await click(within(card).getByRole('button', { name: 'Confirmar' }));
      expect(await within(panel).findByRole('alert', {}, LONG)).toHaveTextContent('Esta propuesta ya no aplica; pídele al copiloto una nueva.');
      expect(within(panel).getByRole('article', { name: 'Propuesta: Corrección' })).toHaveTextContent('Cantidad corregida999 ml');
      expect(client.cubicacion.createFeedback).not.toHaveBeenCalled();
    });

    it('rejects a refinement based on another revision', async () => {
      const client = spied();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      live(client, [turn({ proposals: [proposal({ kind: 'refine', refine: { based_on_revision_id: 'other-revision', feedback_ids: ['f1'] } })] })]);
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Revisión nueva' }, LONG);
      await click(within(card).getByRole('button', { name: 'Confirmar' }));
      expect(await within(card).findByRole('alert', {}, LONG)).toHaveTextContent('Esta propuesta no corresponde a la revisión abierta.');
      expect(client.cubicacion.createRevision).not.toHaveBeenCalled();
    });

    it('shows its own message when the server answers proposal_not_pending', async () => {
      const client = spied();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      live(client, [turn({ proposals: [proposal({ feedback })] })]);
      client.cubicacion.createFeedback.mockRejectedValue(new ApiError(409, 'proposal_not_pending', 'raw server text'));
      const { panel } = await openPanel(client);
      const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
      await click(within(card).getByRole('button', { name: 'Confirmar' }));
      expect(await within(card).findByRole('alert', {}, LONG)).toHaveTextContent('Esta propuesta ya no aplica; pídele al copiloto una nueva.');
      expect(client.cubicacion.createFeedback).toHaveBeenCalledWith(PROJECT, SEEDED_REVISION_ID, feedback, 'p1');
    });

    it('links an evidence only when its page id is safe', async () => {
      const client = withHistory(spied(), [
        turn({
          evidence_links: [
            { evidence_id: 'e1', page_id: 'pg_1-A', label: 'Hoja segura' },
            { evidence_id: 'e2', page_id: '../../admin?x=1', label: 'Hoja rara' },
            { evidence_id: 'e3', page_id: 'a'.repeat(65), label: 'Hoja larga' },
          ],
        }),
      ]);
      const { panel } = await openPanel(client);
      await within(panel).findByText('Hoja rara', {}, LONG);
      const links = within(panel).getAllByRole('link');
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute('href', paths.page(PROJECT, 'pg_1-A'));
      expect(within(panel).getByText('Hoja larga')).toBeInTheDocument();
    });
  });

  it('a capped turn says the usage limit was reached, whatever the limit was', async () => {
    const client = withHistory(spied(), [turn({ status: 'capped', usage: { cost_usd: null, spent_usd: 1, cap_usd: 1 } })]);
    const { panel } = await openPanel(client);
    expect(await within(panel).findByText('Sin IA: se alcanzó el límite de uso del copiloto', {}, LONG)).toBeInTheDocument();
    expect(panel).not.toHaveTextContent('tope de gasto');
  });

  it('cuts a long rationale at 500 characters, with «Ver todo» to read all of it', async () => {
    const rationale = `${'a'.repeat(500)}FINAL`;
    const feedback = { target: { type: 'item' as const, id: '1.2' }, action: 'add_note' as const, rationale };
    const client = withHistory(spied(), [turn({ proposals: [proposal({ feedback })] })]);
    const { panel } = await openPanel(client);
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    expect(card).toHaveTextContent('a'.repeat(500));
    expect(card).not.toHaveTextContent('FINAL');
    const more = within(card).getByRole('button', { name: 'Ver todo' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await click(more);
    expect(card).toHaveTextContent(`${'a'.repeat(500)}FINAL`);
    expect(within(card).getByRole('button', { name: 'Ver menos' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('a short rationale has no «Ver todo»', async () => {
    const feedback = { target: { type: 'item' as const, id: '1.2' }, action: 'add_note' as const, rationale: 'Corto' };
    const client = withHistory(spied(), [turn({ proposals: [proposal({ feedback })] })]);
    const { panel } = await openPanel(client);
    const card = await within(panel).findByRole('article', { name: 'Propuesta: Corrección' }, LONG);
    expect(card).toHaveTextContent('Motivo que se guarda a tu nombre: Corto');
    expect(within(card).queryByRole('button', { name: 'Ver todo' })).not.toBeInTheDocument();
  });
});
