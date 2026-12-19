import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient } from '../../api/mock';
import { AssistantPanel } from '../AssistantPanel';
import { resetAssistantStore, useAssistantStore } from '../store';
import { registrarProveedorAcciones } from './acciones';
import { resetViewAgent, useViewAgent } from './registry';
import type { ViewAgentContext } from './types';

/** The sample building of the simulated app: its conversation loads. */
const SEEDED = '5eed0000-0000-4000-8000-000000000002';
const run = vi.fn();
const openDialog = vi.fn();

const context: ViewAgentContext = {
  id: 'cotizaciones',
  name: 'Cotizaciones',
  projectId: 'p-1',
  commands: { 'crear-solicitud': openDialog },
  questions: [
    {
      id: 'barato',
      label: '¿Cuál es el proveedor más barato por ítem?',
      match: [['mas', 'barato']],
      answer: () => ({
        text: 'El más barato es **Proveedor A**.',
        actions: [
          { kind: 'link', label: 'Ir a Cotizaciones', to: '/projects/p-1/cotizaciones' },
          { kind: 'open', label: 'Crear solicitud', command: 'crear-solicitud' },
          { kind: 'apply', label: 'Usar este precio', question: '¿Escribir $1.000 como precio unitario?', confirmLabel: 'Usar precio', done: 'Listo, precio escrito.', run },
        ],
      }),
    },
    { id: 'otra', label: '¿Qué solicitudes no tienen respuesta?', match: [['sin', 'respuesta']], answer: () => ({ text: 'Dos invitados no han respondido.' }) },
  ],
};

function Harness({ view = context }: { view?: ViewAgentContext | null }) {
  return view ? <WithView view={view} /> : <AssistantPanel projectId="p-1" pageId="" backend={false} placement="dock" />;
}

function WithView({ view }: { view: ViewAgentContext }) {
  useViewAgent(view);
  return <AssistantPanel projectId="p-1" pageId="" backend={false} placement="dock" />;
}

function renderPanel(ui = <Harness />, client = createMockClient({ seed: true })) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <MemoryRouter>{ui}</MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  );
  act(() => useAssistantStore.getState().open());
  return client;
}

/** A viewport that is wide, or narrow (below the 1100 px where the panel covers the page). */
function stubViewport(narrow: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  stubViewport(false);
  run.mockClear();
  openDialog.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAssistantStore();
  resetViewAgent();
  registrarProveedorAcciones(null);
});

const ask = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.type(screen.getByRole('textbox', { name: 'Mensaje' }), `${text}{Enter}`);
};

describe('the panel of a view', () => {
  it('presents the agent of the view and offers its questions', async () => {
    renderPanel();
    expect(await screen.findByRole('heading', { name: 'Especialista en presupuestos' })).toBeInTheDocument();
    expect(screen.getByText('Agente')).toBeInTheDocument();
    expect(screen.getByText('Te ayudo con Cotizaciones')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Preguntas sobre Cotizaciones' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByText('Respuestas calculadas con los datos del proyecto')).toBeInTheDocument();
  });

  it('answers a free text that asks a question of the view, from the data', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'quién es el proveedor más barato');
    const answer = await screen.findByTestId('agent_answer');
    expect(within(answer).getByText('Proveedor A')).toBeInTheDocument();
    expect(within(answer).getByText('Calculado con los datos del proyecto')).toBeInTheDocument();
  });

  it('says it needs the assistant with a model, and offers the questions, when the text matches nothing and there is no backend', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'redacta una carta al mandante');
    const note = await screen.findByTestId('agent_unavailable');
    expect(note).toHaveTextContent('Esta pregunta necesita el asistente con modelo, que no está activado. Prueba con:');
    expect(within(note).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByTestId('agent_answer')).not.toBeInTheDocument();
  });

  it('says there are no questions when no view registered', async () => {
    renderPanel(<Harness view={null} />);
    expect(await screen.findByText(/no tiene preguntas propias/)).toBeInTheDocument();
  });

  it('shows up to three proposals of the agent above the questions, with their reason', async () => {
    registrarProveedorAcciones(() => [1, 2, 3, 4].map((n) => ({ id: `a${n}`, titulo: `Propuesta ${n}`, porque: `Porque ${n}`, to: `/projects/p-1/gestion` })));
    renderPanel();
    const block = await screen.findByTestId('agent_proposals');
    expect(within(block).getByRole('heading', { name: 'Lo que propongo aquí' })).toBeInTheDocument();
    expect(within(block).getAllByRole('listitem')).toHaveLength(3);
    expect(within(block).getByText('Porque 1')).toBeInTheDocument();
    expect(within(block).getByRole('link', { name: 'Ver: Propuesta 1' })).toHaveAttribute('href', '/projects/p-1/gestion');
    // The questions come after the proposals.
    expect(block.compareDocumentPosition(screen.getByRole('list', { name: 'Preguntas sobre Cotizaciones' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no block of proposals while nobody provides them, and survives a provider that fails', async () => {
    registrarProveedorAcciones(() => {
      throw new Error('boom');
    });
    renderPanel();
    await screen.findByRole('heading', { name: 'Especialista en presupuestos' });
    expect(screen.queryByTestId('agent_proposals')).not.toBeInTheDocument();
  });
});

describe('the actions of an answer', () => {
  it('open a dialog of the view only when clicked', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'proveedor más barato');
    await screen.findByTestId('agent_answer');
    expect(openDialog).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Ir a Cotizaciones' })).toHaveAttribute('href', '/projects/p-1/cotizaciones');
  });

  it('close the panel on a narrow screen, where it covers the page, and keep it beside the page on a wide one', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'proveedor más barato');
    await screen.findByTestId('agent_answer');
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
    expect(useAssistantStore.getState().isOpen).toBe(true);
  });

  it('close the panel after a dialog opens on a narrow screen', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'proveedor más barato');
    await screen.findByTestId('agent_answer');
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));
    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(useAssistantStore.getState().isOpen).toBe(false);
  });

  it('ask before changing data: nothing is written until the person confirms, and cancelling writes nothing', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'proveedor más barato');
    await screen.findByTestId('agent_answer');
    expect(run).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Usar este precio' }));
    const card = screen.getByRole('group', { name: 'Usar este precio' });
    expect(within(card).getByText('¿Escribir $1.000 como precio unitario?')).toBeInTheDocument();
    expect(run).not.toHaveBeenCalled();

    await user.click(within(card).getByRole('button', { name: 'Cancelar' }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByText('Cancelado · no cambió nada')).toBeInTheDocument();
  });

  it('write once, after the confirmation', async () => {
    const user = userEvent.setup();
    renderPanel();
    await ask(user, 'proveedor más barato');
    await screen.findByTestId('agent_answer');
    await user.click(screen.getByRole('button', { name: 'Usar este precio' }));
    expect(run).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Usar precio' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Listo, precio escrito.')).toBeInTheDocument();
  });
});

describe('the panel of the editor when its conversation cannot load', () => {
  it('still answers the questions of the view, and says the assistant is not available for the rest', async () => {
    const user = userEvent.setup();
    function Unseeded() {
      useViewAgent({ ...context, id: 'editor', name: 'Editor' });
      return <AssistantPanel projectId="sin-conversacion" pageId="" backend placement="column" />;
    }
    renderPanel(<Unseeded />);
    await screen.findByText('No pudimos cargar la conversación. Inténtalo de nuevo.');
    await ask(user, '¿Qué solicitudes no tienen respuesta?');
    expect(await screen.findByText('Dos invitados no han respondido.')).toBeInTheDocument();
    await ask(user, 'redacta una carta al mandante');
    expect(await screen.findByTestId('agent_unavailable')).toHaveTextContent('no está activado');
  });
});

describe('the panel of the editor (with a backend)', () => {
  const withBackend = () => (
    <>
      <WithBackend />
    </>
  );
  function WithBackend() {
    useViewAgent({ ...context, id: 'editor', name: 'Editor', subject: 'esta hoja' });
    return <AssistantPanel projectId={SEEDED} pageId="" backend placement="column" />;
  }

  it('answers what the view asks from the data and sends the rest to the assistant', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    const send = vi.spyOn(client.assistant, 'sendMessage');
    renderPanel(withBackend(), client);
    expect(await screen.findByRole('heading', { name: 'Cubicador' })).toBeInTheDocument();
    expect(screen.getByText('Te ayudo con esta hoja')).toBeInTheDocument();
    // The conversation is loaded when its examples show.
    await screen.findByRole('list', { name: 'Preguntas sobre Editor' });

    await ask(user, '¿Qué solicitudes no tienen respuesta?');
    expect(await screen.findByText('Dos invitados no han respondido.')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();

    await ask(user, 'redacta una carta al mandante');
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('agent_unavailable')).not.toBeInTheDocument();
  });
});
