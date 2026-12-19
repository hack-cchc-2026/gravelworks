import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiProvider } from '../../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../../api/mock';
import { queryKeys } from '../../../api/queries';
import type { Page } from '../../../api/types';
import { useToolStore } from '../../toolStore';
import { openAreaMenu, openSheet, resetTakeoffStore, useTakeoffStore } from '../takeoffStore';
import { TakeoffNotice } from '../TakeoffNotice';
import { AreaMenu } from './AreaMenu';
import { HOLE_HINT } from './areaTool';

async function setup() {
  const client = createMockClient({ seed: true });
  const page: Page = await client.getPage(MOCK_SEED.pageIds[0]);
  const takeoff = await client.getTakeoff(page.id);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(queryKeys.takeoff(page.id), takeoff);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  const area = takeoff.shapes.find((shape) => shape.type === 'polygon')!;
  return { page, wrapper, area };
}

beforeEach(() => {
  resetTakeoffStore();
  useToolStore.setState({ tool: 'select' });
  openSheet(MOCK_SEED.pageIds[0]);
});

describe('AreaMenu', () => {
  it('«Agregar hueco» turns the hole tool on for that area and says how', async () => {
    const user = userEvent.setup();
    const { page, wrapper, area } = await setup();
    render(
      <>
        <AreaMenu page={page} />
        <TakeoffNotice />
      </>,
      { wrapper },
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    act(() => openAreaMenu({ shapeId: area.id, clientX: 100, clientY: 80 }));
    const item = await screen.findByRole('menuitem', { name: /Agregar hueco/ });
    expect(item).toHaveFocus();

    await user.click(item);
    expect(useToolStore.getState().tool).toBe('backout');
    expect(useTakeoffStore.getState().backoutParentId).toBe(area.id);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(HOLE_HINT);
  });

  it('closes with Esc and with a click outside', async () => {
    const user = userEvent.setup();
    const { page, wrapper, area } = await setup();
    render(<AreaMenu page={page} />, { wrapper });

    act(() => openAreaMenu({ shapeId: area.id, clientX: 100, clientY: 80 }));
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    act(() => openAreaMenu({ shapeId: area.id, clientX: 100, clientY: 80 }));
    await screen.findByRole('menu');
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(useToolStore.getState().tool).toBe('select');
  });
});
