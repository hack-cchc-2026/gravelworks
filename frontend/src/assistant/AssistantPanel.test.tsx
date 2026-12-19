import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import type { AssistantApi, AssistantEvent, AssistantHistory } from '../api/assistant';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { queryKeys } from '../api/queries';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { FakeRecognition, installFakeSpeech } from '../test/fakeSpeech';
import { AskButton } from './AskButton';
import assistantCss from './assistant.css?raw';
import { AssistantPanel, type AssistantPanelProps } from './AssistantPanel';
import { resetAssistantStore } from './store';

async function setup(wrap?: (assistant: AssistantApi) => AssistantApi, props: Partial<AssistantPanelProps> = {}) {
  const base = createMockClient({ seed: true });
  const project = await base.getProject(MOCK_SEED.projectId);
  const [page] = await base.listPages(project.id);
  const client: ApiClient = wrap ? { ...base, assistant: wrap(base.assistant) } : base;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <AskButton />
        <AssistantPanel projectId={project.id} pageId={page.id} {...props} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { client, user, projectId: project.id, pageId: page.id, invalidate };
}

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('assistant_toggle'));
  await screen.findByText('¿En qué te ayudo?');
}

const input = () => screen.getByTestId('assistant_message_input') as HTMLTextAreaElement;

async function propose(user: ReturnType<typeof userEvent.setup>) {
  await user.type(input(), 'Cubica los muros');
  await user.click(screen.getByTestId('assistant_send_button'));
  return screen.findByTestId('assistant_confirmation_confirm_button');
}

const PANEL = 'Pregúntale a GravelWorks';

beforeEach(() => {
  resetAssistantStore();
  resetConditionsStore();
});

describe('assistant panel', () => {
  it('is closed until «Preguntar» opens it, and Escape closes it', async () => {
    const { user } = await setup();
    const toggle = screen.getByTestId('assistant_toggle');
    expect(toggle).toHaveTextContent('Preguntar');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: PANEL })).not.toBeInTheDocument();

    await openPanel(user);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: PANEL })).toBeInTheDocument();
    expect(screen.getByText('Respuestas de IA: revísalas antes de usarlas.')).toBeInTheDocument();
    // Spending is not shown far from the cap.
    expect(screen.queryByText(/usados/)).not.toBeInTheDocument();
    expect(input()).toHaveFocus();

    await user.type(input(), 'x{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: PANEL })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('closes with × and gives the focus back to «Preguntar»; the header button toggles it', async () => {
    const { user } = await setup();
    const toggle = screen.getByTestId('assistant_toggle');
    await openPanel(user);

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: PANEL })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();

    await user.click(toggle);
    expect(screen.getByRole('region', { name: PANEL })).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByRole('region', { name: PANEL })).not.toBeInTheDocument();
  });

  it('keeps the conversation and the draft while closed', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.type(input(), 'a medio escribir');
    await user.click(screen.getByTestId('assistant_toggle'));
    await user.click(screen.getByTestId('assistant_toggle'));
    expect(input().value).toBe('a medio escribir');
  });

  it('has a one-line message box that does not grow', async () => {
    const { user } = await setup();
    await openPanel(user);
    expect(input()).toHaveAttribute('rows', '1');
    expect(input()).toHaveClass('gw-assistant__field');

    const rule = assistantCss.match(/\.gw-assistant__input \.gw-assistant__field \{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/resize:\s*none/);
    expect(rule).toMatch(/max-height:\s*var\(--control-height\)/);
  });

  it('suggests prompts for the sheet; a click fills the box without sending', async () => {
    const send = vi.fn();
    const { user } = await setup((assistant) => ({
      ...assistant,
      sendMessage: async (...args) => {
        send();
        return assistant.sendMessage(...args);
      },
    }));
    await openPanel(user);

    const examples = within(screen.getByRole('list', { name: 'Ejemplos' }));
    const buttons = examples.getAllByRole('button');
    expect(buttons).toHaveLength(3);
    const first = buttons[0].textContent ?? '';
    await user.click(buttons[0]);

    expect(input().value).toBe(first);
    expect(input()).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText('¿En qué te ayudo?')).toBeInTheDocument();
  });

  it.each([
    ['medir', 'Medir', ['Mide los muros de esta planta', 'Cuenta las puertas y ventanas', 'Calcula el área de las losas']],
    ['presupuestar', 'Presupuestar', ['Arma el presupuesto con los APU de referencia', '¿Qué partidas no tienen precio?', 'Desglosa el hormigón por grado']],
    ['licitar', 'Licitar', ['¿Qué cotizaciones faltan?', 'Resume las aclaraciones del mandante', '¿Qué entregables vencen esta semana?']],
  ] as const)('offers the three prompts of the stage %s; a click fills the box and sends nothing', async (stage, label, prompts) => {
    const send = vi.fn();
    const { user } = await setup(
      (assistant) => ({
        ...assistant,
        sendMessage: async (...args) => {
          send();
          return assistant.sendMessage(...args);
        },
      }),
      { stage },
    );
    await openPanel(user);

    const list = screen.getByRole('list', { name: `Ejemplos de la etapa ${label}` });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(prompts);
    // The prompts of the sheet are still there, in their own list.
    expect(within(screen.getByRole('list', { name: 'Ejemplos' })).getAllByRole('button')).toHaveLength(3);

    await user.click(within(list).getByRole('button', { name: prompts[1] }));
    expect(input().value).toBe(prompts[1]);
    expect(input()).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
    // Nothing was sent: the empty conversation is still on screen.
    expect(screen.getByText('¿En qué te ayudo?')).toBeInTheDocument();
  });

  it('offers no prompts of a stage when the panel does not know the stage', async () => {
    const { user } = await setup();
    await openPanel(user);
    expect(screen.queryByRole('list', { name: /Ejemplos de la etapa/ })).not.toBeInTheDocument();
  });

  it('suggests prompts about the active condition', async () => {
    const { client, user, projectId } = await setup();
    const [condition] = await client.listConditions(projectId);
    useConditionsStore.getState().setActiveCondition(condition.id);
    await openPanel(user);

    await waitFor(() => expect(screen.getByRole('list', { name: 'Ejemplos' })).toHaveTextContent(`«${condition.name}»`));
  });

  it('answers a question with streamed Markdown text', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.type(input(), '¿Qué puedes hacer?');
    await user.click(screen.getByTestId('assistant_send_button'));

    expect(await screen.findByText('Proponer', { exact: false })).toBeInTheDocument();
    const bold = await screen.findByText('partidas');
    expect(bold.tagName).toBe('STRONG');
    expect(screen.getByText('¿Qué puedes hacer?')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('assistant_send_button')).toBeInTheDocument());
    expect(screen.queryByTestId('assistant_status')).not.toBeInTheDocument();
  });

  it('proposes, confirms, shows the receipt, refreshes the data and undoes', async () => {
    const { user, client, pageId, projectId, invalidate } = await setup();
    const shapesBefore = (await client.getTakeoff(pageId)).shapes.length;
    const conditionsBefore = (await client.listConditions(projectId)).length;
    await openPanel(user);

    const confirm = await propose(user);
    expect(screen.getByText(/¿Crear 2 partidas y dibujar 5 mediciones en A-101/)).toBeInTheDocument();
    expect(screen.getByText('2 partidas · 5 mediciones · podrás deshacerlo después')).toBeInTheDocument();
    expect(confirm).toHaveTextContent('Aplicar');
    // Nothing was written yet.
    expect((await client.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);

    await user.click(confirm);

    expect(await screen.findByText('2 partidas creadas · 5 mediciones dibujadas')).toBeInTheDocument();
    expect(screen.getByText('Confirmado')).toBeInTheDocument();
    // The card already shows the decision: no 'Aplicar' bubble from the user after it.
    expect(Array.from(document.querySelectorAll('.gw-assistant__user'), (n) => n.textContent)).not.toContain('Aplicar');
    expect((await client.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore + 5);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.takeoff(pageId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.quantities(projectId) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.conditions(projectId) });

    const undo = await screen.findByTestId('assistant_undo_button');
    await waitFor(() => expect(undo).toBeEnabled());
    invalidate.mockClear();
    await user.click(undo);

    expect(await screen.findByText('Se deshicieron los cambios de este mensaje.')).toBeInTheDocument();
    expect((await client.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
    expect(await client.listConditions(projectId)).toHaveLength(conditionsBefore);
    expect(screen.queryByTestId('assistant_undo_button')).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.takeoff(pageId) });
  });

  it('cancelling a card writes nothing and shows the result', async () => {
    const { user, client, pageId } = await setup();
    const shapesBefore = (await client.getTakeoff(pageId)).shapes.length;
    await openPanel(user);
    await propose(user);

    await user.click(screen.getByTestId('assistant_confirmation_cancel_button'));

    expect(await screen.findByText('Cancelado · no cambió nada')).toBeInTheDocument();
    expect(Array.from(document.querySelectorAll('.gw-assistant__user'), (n) => n.textContent)).not.toContain('Cancelar');
    expect(screen.queryByTestId('assistant_confirmation_confirm_button')).not.toBeInTheDocument();
    expect((await client.getTakeoff(pageId)).shapes).toHaveLength(shapesBefore);
  });

  it('a new message leaves the pending card expired', async () => {
    const { user } = await setup();
    await openPanel(user);
    await propose(user);

    await user.type(input(), '¿Y esto?');
    await user.click(screen.getByTestId('assistant_send_button'));

    expect(await screen.findByText('Venció · no cambió nada')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant_confirmation_confirm_button')).not.toBeInTheDocument();
  });

  it('Enter sends and Shift+Enter adds a line', async () => {
    const { user } = await setup();
    await openPanel(user);

    await user.type(input(), 'primera{Shift>}{Enter}{/Shift}segunda');
    expect(input().value).toBe('primera\nsegunda');
    // Nothing was sent: the conversation is still empty.
    expect(screen.getByText('¿En qué te ayudo?')).toBeInTheDocument();

    await user.type(input(), '{Enter}');
    expect(input().value).toBe('');
    expect(await screen.findByText(/primera/)).toBeInTheDocument();
  });

  it('gives the draft back and explains when the assistant is not configured (503)', async () => {
    const { user } = await setup((assistant) => ({
      ...assistant,
      sendMessage: async () => {
        throw new ApiError(503, 'assistant_unconfigured', 'no configurado');
      },
    }));
    await openPanel(user);

    await user.type(input(), 'Cubica los muros');
    await user.click(screen.getByTestId('assistant_send_button'));

    expect(await screen.findByRole('alert')).toHaveTextContent('El asistente no está configurado en este ambiente.');
    await waitFor(() => expect(input().value).toBe('Cubica los muros'));
    expect(screen.queryByTestId('assistant_status')).not.toBeInTheDocument();
    expect(input()).toBeEnabled();
  });

  it('turns Send into Stop while it works, and Stop ends the turn', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { user } = await setup((assistant) => ({
      ...assistant,
      // The stream stays open until the gate is released or the turn is stopped.
      sendMessage: async (projectId, body, onEvent, signal) => {
        const stream = assistant.sendMessage(projectId, body, onEvent, signal);
        await Promise.race([gate, new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve()))]);
        return stream;
      },
    }));
    await openPanel(user);
    await user.type(input(), '¿Hola?');
    await user.click(screen.getByTestId('assistant_send_button'));

    expect(await screen.findByTestId('assistant_stop_button')).toBeEnabled();
    expect(screen.queryByTestId('assistant_send_button')).not.toBeInTheDocument();
    expect(screen.getByTestId('assistant_status')).toBeInTheDocument();

    release();
    expect(await screen.findByTestId('assistant_send_button')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant_stop_button')).not.toBeInTheDocument();
  });

  it('Stop asks the backend to stop the message', async () => {
    const stop = vi.fn(async () => ({ status: 'cancelled' }));
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { user } = await setup((assistant) => ({
      ...assistant,
      stop,
      sendMessage: async (projectId, body, onEvent, signal) => {
        await assistant.sendMessage(projectId, body, onEvent, signal);
        await gate;
      },
    }));
    await openPanel(user);
    await user.type(input(), '¿Hola?');
    await user.click(screen.getByTestId('assistant_send_button'));
    await user.click(await screen.findByTestId('assistant_stop_button'));

    expect(stop).toHaveBeenCalledTimes(1);
    release();
  });

  it('disables the composer at the spending cap', async () => {
    const { user } = await setup((assistant) => ({
      ...assistant,
      getHistory: async (projectId) => {
        const history = await assistant.getHistory(projectId);
        return { ...history, conversation: { ...history.conversation, spent_usd: 10, cap_usd: 10 } };
      },
    }));
    await openPanel(user);
    expect(await screen.findByText('Esta conversación llegó a su tope de gasto. Inicia una nueva.')).toBeInTheDocument();
    expect(input()).toBeDisabled();
    expect(screen.getByText('US$ 10,00 de US$ 10,00 usados')).toHaveClass('gw-assistant__usage--high');
    // No examples to fill a box that cannot send.
    expect(screen.queryByRole('list', { name: 'Ejemplos' })).not.toBeInTheDocument();
  });

  it('reconnects with the last sequence when the stream ends early, then loads the history', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const resume = vi.fn();
    const run = (sequence: number, type: string, data: unknown) => ({ type, sequence, data }) as AssistantEvent;
    const finalHistory: AssistantHistory = {
      conversation: { id: 'c', spent_usd: 0.07, cap_usd: 10, unpriced_attempts: 0, trade_guides: [] },
      messages: [
        { id: 'u', message_id: 'm', role: 'user', turn_id: 't', content: 'Hola', payload: {}, created_at: null },
        { id: 'a', message_id: 'm', role: 'assistant', turn_id: 't', content: 'Respuesta completa', payload: {}, created_at: null },
      ],
      operations: [{ message_id: 'm', turn_id: 't', status: 'completed' }],
    };
    let histories = 0;
    const { user } = await setup(
      (assistant) => ({
        ...assistant,
        getHistory: async (projectId) => {
          histories += 1;
          const base = await assistant.getHistory(projectId);
          if (histories === 1) return base;
          // While the turn is still active the history says so; once it ends it has the final text.
          return histories === 2
            ? { ...base, operations: [{ message_id: 'm', turn_id: 't', status: 'active' }] }
            : finalHistory;
        },
        sendMessage: async (_p, _b, onEvent) => {
          onEvent(run(1, 'run.started', { message_id: 'm', conversation_id: 'c', turn_id: 't', status: 'active' }));
          onEvent(run(2, 'agent.text.delta', { text: 'Respuesta ' }));
        },
        resumeStream: async (_p, messageId, after, onEvent) => {
          resume(messageId, after);
          onEvent(run(2, 'agent.text.delta', { text: 'Respuesta ' }));
          onEvent(run(3, 'agent.text.delta', { text: 'completa' }));
          onEvent(run(4, 'operation.completed', { status: 'completed' }));
        },
      }),
      { sleep },
    );
    await openPanel(user);
    await user.type(input(), 'Hola');
    await user.click(screen.getByTestId('assistant_send_button'));

    expect(await screen.findByText('Respuesta completa')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('assistant_send_button')).toBeInTheDocument());
    expect(resume).toHaveBeenCalledWith(expect.any(String), 2);
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(screen.getAllByText('Respuesta completa')).toHaveLength(1);
  });

  it('gives up after five reconnections and offers to reload', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const { user } = await setup(
      (assistant) => ({
        ...assistant,
        getHistory: async (projectId) => {
          const base = await assistant.getHistory(projectId);
          return { ...base, operations: [{ message_id: 'm', turn_id: 't', status: 'active' }] };
        },
        sendMessage: async (_p, _b, onEvent) => {
          onEvent({ type: 'run.started', sequence: 1, data: { message_id: 'm', conversation_id: 'c', turn_id: 't', status: 'active' } });
        },
        resumeStream: async () => {},
      }),
      { sleep },
    );
    // The first history load already reports an active turn, so the panel re-attaches on open.
    await user.click(screen.getByTestId('assistant_toggle'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Se perdió la conexión con el asistente. Vuelve a cargar la conversación.');
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000, 8000, 10000]);
    expect(screen.getByRole('button', { name: 'Recargar conversación' })).toBeInTheDocument();
  });

  it('resets the conversation', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.type(input(), '¿Hola?');
    await user.click(screen.getByTestId('assistant_send_button'));
    await screen.findByText('Proponer', { exact: false });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nueva conversación' })).toBeEnabled());

    const newConversation = screen.getByRole('button', { name: 'Nueva conversación' });

    // With messages it asks first; Cancelar keeps everything and gives the focus back.
    await user.click(newConversation);
    let question = screen.getByRole('alertdialog', { name: 'Nueva conversación' });
    expect(question).toHaveTextContent('¿Empezar una conversación nueva? La actual se borra.');
    expect(within(question).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(document.querySelector('.gw-assistant__user')).not.toBeNull();
    expect(newConversation).toHaveFocus();

    // Escape cancels too, without closing the panel.
    await user.click(newConversation);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: PANEL })).toBeInTheDocument();
    expect(newConversation).toHaveFocus();
    expect(document.querySelector('.gw-assistant__user')).not.toBeNull();

    await user.click(newConversation);
    question = screen.getByRole('alertdialog', { name: 'Nueva conversación' });
    await user.click(within(question).getByRole('button', { name: 'Borrar y empezar' }));

    expect(await screen.findByText('¿En qué te ayudo?')).toBeInTheDocument();
    expect(document.querySelector('.gw-assistant__user')).toBeNull();
  });

  it('drops the reset question when the panel closes', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.type(input(), '¿Hola?');
    await user.click(screen.getByTestId('assistant_send_button'));
    await screen.findByText('Proponer', { exact: false });
    const newConversation = screen.getByRole('button', { name: 'Nueva conversación' });
    await waitFor(() => expect(newConversation).toBeEnabled());

    // Closed with ×
    await user.click(newConversation);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByTestId('assistant_toggle'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // Closed with «Preguntar» in the header
    await user.click(newConversation);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('assistant_toggle'));
    await user.click(screen.getByTestId('assistant_toggle'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(document.querySelector('.gw-assistant__user')).not.toBeNull();
  });

  it('starts a new conversation without asking when there is nothing to lose', async () => {
    const reset = vi.fn();
    const { user } = await setup((assistant) => ({
      ...assistant,
      reset: async (...args: Parameters<AssistantApi['reset']>) => {
        reset();
        return assistant.reset(...args);
      },
    }));
    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Nueva conversación' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(reset).toHaveBeenCalledTimes(1));
  });

  it('explains when undo is not available in this environment', async () => {
    const { user } = await setup((assistant) => ({
      ...assistant,
      undoTurn: async () => {
        throw new ApiError(404, 'not_found', 'nope');
      },
    }));
    await openPanel(user);
    await user.click(await propose(user));
    const undo = await screen.findByTestId('assistant_undo_button');
    await waitFor(() => expect(undo).toBeEnabled());
    await user.click(undo);

    expect(await screen.findByRole('alert')).toHaveTextContent('Deshacer todavía no está disponible en este ambiente.');
  });
});

describe('dictation in the assistant', () => {
  let uninstall: () => void = () => {};
  beforeEach(() => {
    resetAssistantStore();
    resetConditionsStore();
    uninstall = installFakeSpeech();
  });
  afterEach(() => uninstall());

  const mic = () => screen.getByRole('button', { name: 'Dictar' });

  it('adds what was heard to the draft and never sends it', async () => {
    const send = vi.fn();
    const { user } = await setup((assistant) => ({
      ...assistant,
      sendMessage: async (...args) => {
        send();
        return assistant.sendMessage(...args);
      },
    }));
    await openPanel(user);
    await user.type(input(), 'Hola,');

    await user.click(mic());
    expect(mic()).toHaveAttribute('aria-pressed', 'true');
    expect(mic()).toHaveAttribute('title', 'Detener dictado');
    const recognition = FakeRecognition.latest();

    act(() => recognition.hear('mide los', false));
    expect(input().value).toBe('Hola, mide los');
    act(() => recognition.hear('mide los muros', true));
    act(() => recognition.onend?.());

    expect(input().value).toBe('Hola, mide los muros');
    expect(mic()).toHaveAttribute('aria-pressed', 'false');
    expect(send).not.toHaveBeenCalled();
  });

  it('stops with a second click and with Escape, which does not close the panel', async () => {
    const { user } = await setup();
    await openPanel(user);

    await user.click(mic());
    await user.click(mic());
    expect(FakeRecognition.latest().stopped).toBe(true);
    expect(mic()).toHaveAttribute('aria-pressed', 'false');

    await user.click(mic());
    await user.keyboard('{Escape}');
    expect(FakeRecognition.latest().stopped).toBe(true);
    expect(screen.getByRole('region', { name: PANEL })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: PANEL })).not.toBeInTheDocument();
  });

  it('sending sends what is on screen and turns the microphone off', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.click(mic());
    const recognition = FakeRecognition.latest();
    act(() => recognition.hear('cuánto mide el radier', false));

    await user.click(screen.getByTestId('assistant_send_button'));
    expect(recognition.aborted).toBe(true);
    expect(await screen.findByText('cuánto mide el radier')).toBeInTheDocument();
    expect(input().value).toBe('');
  });

  it('closing the panel turns the microphone off', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.click(mic());
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(FakeRecognition.latest().aborted).toBe(true);
  });

  it('explains an error with a short notice chosen by its code', async () => {
    const { user } = await setup();
    await openPanel(user);
    await user.click(mic());
    act(() => FakeRecognition.latest().fail('no-speech'));
    expect(screen.getByText('No se escuchó nada. Intenta de nuevo.')).toBeInTheDocument();
  });

  it('is disabled at the spending cap', async () => {
    const { user } = await setup((assistant) => ({
      ...assistant,
      getHistory: async (projectId) => {
        const history = await assistant.getHistory(projectId);
        return { ...history, conversation: { ...history.conversation, spent_usd: 10, cap_usd: 10 } };
      },
    }));
    await user.click(screen.getByTestId('assistant_toggle'));
    await screen.findByText('Esta conversación llegó a su tope de gasto. Inicia una nueva.');
    expect(mic()).toBeDisabled();
  });

  it('has no button where the browser cannot dictate', async () => {
    uninstall();
    const { user } = await setup();
    await openPanel(user);
    expect(screen.queryByRole('button', { name: 'Dictar' })).not.toBeInTheDocument();
    expect(screen.getByTestId('assistant_send_button')).toBeInTheDocument();
  });
});
