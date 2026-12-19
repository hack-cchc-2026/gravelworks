import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { queryKeys } from '../../api/queries';
import type { Condition, Page, TakeoffResponse } from '../../api/types';
import { ConditionsPanel } from '../../conditions/ConditionsPanel';
import { resetConditionsStore, useConditionsStore, useSetActiveCondition } from '../../conditions/store';
import { useToolStore } from '../toolStore';
import { AREA_HINT, armToolFor, useToolDisarming } from './arming';
import { createShapeCommands, shapeCallsSettled } from './commands';
import { HistoryButtons } from './HistoryButtons';
import { deleteSelection } from './interaction';
import { MeasureButton } from './MeasureButton';
import { NOTICE_MS, TakeoffNotice } from './TakeoffNotice';
import { notify, openSheet, recordGesture, resetTakeoffStore, setChain, setSelection, useTakeoffStore } from './takeoffStore';

async function setup() {
  const client = createMockClient({ seed: true });
  const page: Page = await client.getPage(MOCK_SEED.pageIds[0]);
  const conditions = await client.listConditions(page.project_id);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(queryKeys.takeoff(page.id), await client.getTakeoff(page.id));
  queryClient.setQueryData(queryKeys.conditions(page.project_id), conditions);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  const kind = (k: Condition['kind']) => conditions.find((c) => c.kind === k)!;
  return { client, page, wrapper, kind, queryClient };
}

beforeEach(() => {
  resetTakeoffStore();
  resetConditionsStore();
  useToolStore.setState({ tool: 'select' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('arming the tool', () => {
  const rowButton = (condition: Condition) =>
    screen.getByRole('button', { name: new RegExp(`^(Lineal|Área|Conteo): ${condition.name}`) });

  it('arms Línea or Conteo when the partida is chosen in the panel, again after Esc', async () => {
    const user = userEvent.setup();
    const { page, wrapper, kind } = await setup();
    render(
      <>
        <ConditionsPanel projectId={page.project_id} pageId={page.id} />
        <Disarming />
      </>,
      { wrapper },
    );

    await user.click(await screen.findByRole('button', { name: new RegExp(`^Lineal: ${kind('linear').name}`) }));
    expect(useToolStore.getState().tool).toBe('line');
    expect(useConditionsStore.getState().activeConditionId).toBe(kind('linear').id);

    await user.click(rowButton(kind('count')));
    expect(useToolStore.getState().tool).toBe('count');

    // Esc goes back to Seleccionar; the partida stays active and choosing it again re-arms.
    act(() => useToolStore.getState().setTool('select'));
    expect(useConditionsStore.getState().activeConditionId).toBe(kind('count').id);
    await user.click(rowButton(kind('count')));
    expect(useToolStore.getState().tool).toBe('count');

    // An area partida arms Área and says how an area is drawn.
    await user.click(rowButton(kind('area')));
    expect(useToolStore.getState().tool).toBe('area');
    expect(useTakeoffStore.getState().armedConditionId).toBe(kind('area').id);
    expect(useTakeoffStore.getState().notice?.text).toBe(AREA_HINT);
  });

  it('does not arm anything when the active partida is set straight in the store', async () => {
    const { wrapper, kind } = await setup();
    const { result } = renderHook(
      () => {
        useToolDisarming();
        return useSetActiveCondition();
      },
      { wrapper },
    );
    act(() => result.current(kind('linear').id));
    expect(useToolStore.getState().tool).toBe('select');
    act(() => result.current(kind('count').id));
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('goes back to Seleccionar when the active partida changes by another way', async () => {
    const { wrapper, kind } = await setup();
    const { result } = renderHook(
      () => {
        useToolDisarming();
        return useSetActiveCondition();
      },
      { wrapper },
    );
    act(() => {
      result.current(kind('linear').id);
      armToolFor(kind('linear'));
    });
    expect(useToolStore.getState().tool).toBe('line');
    act(() => result.current(kind('count').id)); // e.g. the assistant
    await waitFor(() => expect(useToolStore.getState().tool).toBe('select'));
  });
});

function Disarming() {
  useToolDisarming();
  return null;
}

describe('MeasureButton', () => {
  it('shows for the active partida, pressed while its tool is armed, and toggles it', async () => {
    const user = userEvent.setup();
    const { page, wrapper, kind } = await setup();
    render(<MeasureButton page={page} />, { wrapper });
    expect(screen.queryByRole('button', { name: /^Medir/ })).not.toBeInTheDocument();

    // An area partida can be measured too.
    act(() => useConditionsStore.getState().setActiveCondition(kind('area').id));
    expect(await screen.findByRole('button', { name: `Medir «${kind('area').name}»` })).toHaveAttribute('aria-pressed', 'false');

    // Made active without the panel (say, by the assistant): shown, but not armed.
    const wall = kind('linear');
    act(() => useConditionsStore.getState().setActiveCondition(wall.id));
    const button = await screen.findByRole('button', { name: `Medir «${wall.name}»` });
    expect(button).toHaveAttribute('title', `Medir «${wall.name}»`);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(useToolStore.getState().tool).toBe('select');

    await user.click(button);
    expect(useToolStore.getState().tool).toBe('line');
    expect(button).toHaveAttribute('aria-pressed', 'true');

    await user.click(button);
    expect(useToolStore.getState().tool).toBe('select');
    expect(button).toHaveAttribute('aria-pressed', 'false');

    const lamps = kind('count');
    act(() => useConditionsStore.getState().setActiveCondition(lamps.id));
    await user.click(screen.getByRole('button', { name: `Medir «${lamps.name}»` }));
    expect(useToolStore.getState().tool).toBe('count');
  });
});

describe('HistoryButtons', () => {
  it('are disabled with nothing to undo or redo, and undo one step with one call', async () => {
    const user = userEvent.setup();
    const { client, page, wrapper, queryClient } = await setup();
    const batch = vi.spyOn(client, 'shapesBatch');
    render(<HistoryButtons page={page} />, { wrapper });
    const undo = screen.getByRole('button', { name: 'Deshacer' });
    const redo = screen.getByRole('button', { name: 'Rehacer' });
    expect(undo).toBeDisabled();
    expect(redo).toBeDisabled();
    expect(undo).toHaveAttribute('title', 'Deshacer (Ctrl+Z)');
    expect(redo).toHaveAttribute('title', 'Rehacer (Ctrl+Shift+Z)');

    const shape = (await client.getTakeoff(page.id)).shapes[0];
    act(() => {
      openSheet(page.id);
      recordGesture(page.id, { before: [], after: [shape] });
    });
    expect(undo).toBeEnabled();
    await user.click(undo);
    await shapeCallsSettled();
    expect(batch).toHaveBeenCalledWith(page.id, { upserts: [], deletes: [shape.id] });
    await waitFor(() => expect(redo).toBeEnabled());
    expect(undo).toBeDisabled();
    expect(queryClient.getQueryData<{ shapes: { id: string }[] }>(queryKeys.takeoff(page.id))!.shapes.some((s) => s.id === shape.id)).toBe(false);
  });

  it('can undo a point of an open line, and cannot redo meanwhile', async () => {
    const { page, wrapper } = await setup();
    render(<HistoryButtons page={page} />, { wrapper });
    act(() => {
      openSheet(page.id);
      setChain({ conditionId: 'c', points: [{ x: 0.1, y: 0.1 }] });
    });
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Rehacer' })).toBeDisabled();
  });
});

describe('TakeoffNotice', () => {
  it('shows a message for a few seconds', () => {
    vi.useFakeTimers();
    render(<TakeoffNotice />);
    act(() => notify('Ese punto está fuera de la hoja'));
    expect(screen.getByRole('status')).toHaveTextContent('Ese punto está fuera de la hoja');
    act(() => vi.advanceTimersByTime(NOTICE_MS + 10));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers «Deshacer» after a delete, which brings the shape back like Ctrl+Z', async () => {
    const { client, page, queryClient } = await setup();
    openSheet(page.id);
    const commands = createShapeCommands({ api: client, queryClient, pageId: page.id, projectId: page.project_id });
    const takeoff = () => queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(page.id))!;
    const shape = takeoff().shapes[0];
    const user = userEvent.setup();
    render(<TakeoffNotice />);

    act(() => {
      setSelection([shape.id]);
      deleteSelection({ shapes: takeoff().shapes, commands });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Forma borrada');
    expect(takeoff().shapes.some((s) => s.id === shape.id)).toBe(false);

    // Right away, while the delete may still be on its way: the undo waits for it.
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await waitFor(() => expect(takeoff().shapes.some((s) => s.id === shape.id)).toBe(true));
    await shapeCallsSettled();
    expect(useTakeoffStore.getState().history.undo).toEqual([]);
    expect(useTakeoffStore.getState().history.redo).toHaveLength(1);
  });

  it('shows errors as alerts', () => {
    render(<TakeoffNotice />);
    act(() => notify('Esa forma no es válida.', 'error'));
    expect(screen.getByRole('alert')).toHaveTextContent('Esa forma no es válida.');
  });
});
