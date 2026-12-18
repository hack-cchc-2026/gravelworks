import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { queryKeys } from '../../api/queries';
import type { Condition, Page } from '../../api/types';
import { resetConditionsStore, useConditionsStore } from '../../conditions/store';
import { useToolStore } from '../toolStore';
import { AREAS_SOON, useToolArming } from './arming';
import { shapeCallsSettled } from './commands';
import { HistoryButtons } from './HistoryButtons';
import { NOTICE_MS, TakeoffNotice } from './TakeoffNotice';
import { notify, openSheet, recordGesture, resetTakeoffStore, setChain, useTakeoffStore } from './takeoffStore';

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

describe('useToolArming', () => {
  it('arms the tool of the active partida and lets go of the partida when the tool is left', async () => {
    const { page, wrapper, kind } = await setup();
    renderHook(() => useToolArming(page.project_id), { wrapper });
    const activate = (id: string | null) => act(() => useConditionsStore.getState().setActiveCondition(id));

    activate(kind('linear').id);
    await waitFor(() => expect(useToolStore.getState().tool).toBe('line'));
    activate(kind('count').id);
    await waitFor(() => expect(useToolStore.getState().tool).toBe('count'));
    expect(useConditionsStore.getState().activeConditionId).toBe(kind('count').id);

    // Esc or Seleccionar: back to select, and the partida is no longer active.
    act(() => useToolStore.getState().setTool('select'));
    expect(useConditionsStore.getState().activeConditionId).toBeNull();

    // Clicking it again arms the tool again.
    activate(kind('count').id);
    await waitFor(() => expect(useToolStore.getState().tool).toBe('count'));
  });

  it('leaves Seleccionar for an area partida and says areas come later', async () => {
    const { page, wrapper, kind } = await setup();
    renderHook(() => useToolArming(page.project_id), { wrapper });
    act(() => useConditionsStore.getState().setActiveCondition(kind('linear').id));
    await waitFor(() => expect(useToolStore.getState().tool).toBe('line'));
    act(() => useConditionsStore.getState().setActiveCondition(kind('area').id));
    await waitFor(() => expect(useToolStore.getState().tool).toBe('select'));
    expect(useConditionsStore.getState().activeConditionId).toBe(kind('area').id);
    expect(useTakeoffStore.getState().notice?.text).toBe(AREAS_SOON);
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

  it('shows errors as alerts', () => {
    render(<TakeoffNotice />);
    act(() => notify('Esa forma no es válida.', 'error'));
    expect(screen.getByRole('alert')).toHaveTextContent('Esa forma no es válida.');
  });
});
