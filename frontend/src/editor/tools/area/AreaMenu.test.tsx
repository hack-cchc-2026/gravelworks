import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../../api/mock';
import { queryKeys } from '../../../api/queries';
import type { Page, TakeoffResponse } from '../../../api/types';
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
  return { page, wrapper, area, queryClient };
}

afterEach(() => {
  vi.restoreAllMocks();
});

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

  it('gives the focus back with Esc to what had it', async () => {
    const user = userEvent.setup();
    const { page, wrapper, area } = await setup();
    render(
      <>
        <button type="button">Antes</button>
        <AreaMenu page={page} />
      </>,
      { wrapper },
    );
    const before = screen.getByRole('button', { name: 'Antes' });
    before.focus();
    act(() => openAreaMenu({ shapeId: area.id, clientX: 100, clientY: 80 }));
    expect(await screen.findByRole('menuitem')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(before).toHaveFocus();
  });

  it('opens to the left and upwards near the right and bottom edges', async () => {
    const { page, wrapper, area } = await setup();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const overflow = this.classList.contains('gw-menu') && !this.classList.contains('gw-menu--end');
      const right = overflow ? window.innerWidth + 50 : 10;
      return { right, bottom: overflow ? window.innerHeight + 50 : 10 } as DOMRect;
    });
    render(<AreaMenu page={page} />, { wrapper });
    act(() => openAreaMenu({ shapeId: area.id, clientX: window.innerWidth - 5, clientY: window.innerHeight - 5 }));
    const menu = await screen.findByRole('menu');
    expect(menu).toHaveClass('gw-menu--end');
    expect(menu).toHaveClass('gw-menu--up');
  });

  it('opens to the right and down when there is room', async () => {
    const { page, wrapper, area } = await setup();
    render(<AreaMenu page={page} />, { wrapper });
    act(() => openAreaMenu({ shapeId: area.id, clientX: 10, clientY: 10 }));
    const menu = await screen.findByRole('menu');
    expect(menu).not.toHaveClass('gw-menu--end');
    expect(menu).not.toHaveClass('gw-menu--up');
  });

  it('closes for good when its area goes (an undo), so a redo does not bring it back', async () => {
    const { page, wrapper, area, queryClient } = await setup();
    render(<AreaMenu page={page} />, { wrapper });
    act(() => openAreaMenu({ shapeId: area.id, clientX: 100, clientY: 80 }));
    await screen.findByRole('menu');

    const key = queryKeys.takeoff(page.id);
    const takeoff = queryClient.getQueryData<TakeoffResponse>(key)!;
    act(() => queryClient.setQueryData(key, { ...takeoff, shapes: takeoff.shapes.filter((s) => s.id !== area.id) }));
    await waitFor(() => expect(useTakeoffStore.getState().areaMenu).toBeNull());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // The redo puts the area back: the menu stays closed once the cache has been read again.
    await act(async () => {
      queryClient.setQueryData(key, takeoff);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
