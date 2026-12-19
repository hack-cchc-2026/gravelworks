import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import { queryKeys } from '../../api/queries';
import type { Condition, Page, Point, Shape, TakeoffResponse } from '../../api/types';
import { resetConditionsStore, useConditionsStore } from '../../conditions/store';
import { useToolStore } from '../toolStore';
import { PlanViewContext, type PlanView } from '../viewContext';
import { PlanZoomContext, type PlanZoom } from '../zoomContext';
import { HOLE_HINT } from './area/areaTool';
import { CanvasContextMenu } from './CanvasContextMenu';
import { shapeCallsSettled } from './commands';
import { NO_MENU_WHILE_DRAWING } from './contextMenu';
import { openSheet, recordGesture, resetTakeoffStore, setChain, setSelection, useTakeoffStore } from './takeoffStore';
import { TakeoffNotice } from './TakeoffNotice';

const pageId = MOCK_SEED.pageIds[0];

/** The sheet is 1000 × 500 px at zoom 1, from the top-left corner of the viewport. */
const view: PlanView = {
  fit: { offset: { x: 0, y: 0 }, width: 1000, height: 500 },
  zoom: 1,
  clientToPlan: (x, y) => ({ x: x / 1000, y: y / 500 }),
  planToClient: (p) => ({ x: p.x * 1000, y: p.y * 500 }),
  subscribePointer: () => () => {},
};
const client = (p: Point) => ({ clientX: p.x * 1000, clientY: p.y * 500 });
/** Inside the seeded Radier (an L-shaped area). */
const ON_AREA = { x: 0.45, y: 0.3 };
/** Off the sheet: nothing there. */
const EMPTY = { clientX: 1200, clientY: 700 };

async function setup(zoomLevel = 1) {
  const api = createMockClient({ seed: true });
  const page: Page = await api.getPage(pageId);
  const takeoff = await api.getTakeoff(pageId);
  const conditions = await api.listConditions(page.project_id);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData(queryKeys.takeoff(pageId), takeoff);
  queryClient.setQueryData(queryKeys.conditions(page.project_id), conditions);
  const zoom: PlanZoom = { zoom: zoomLevel, zoomIn: vi.fn(), zoomOut: vi.fn(), fit: vi.fn(), fitSheet: vi.fn(), centerOn: vi.fn() };

  function Harness({ children }: { children?: ReactNode }) {
    const frame = useRef<HTMLDivElement>(null);
    return (
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api}>
          <PlanViewContext.Provider value={view}>
            <PlanZoomContext.Provider value={zoom}>
              <div ref={frame} className="gw-viewer">
                <div className="gw-viewer__stage" data-testid="stage" />
                <button type="button">Riel</button>
              </div>
              {children}
              <CanvasContextMenu page={page} frame={frame} />
              <TakeoffNotice />
            </PlanZoomContext.Provider>
          </PlanViewContext.Provider>
        </ApiProvider>
      </QueryClientProvider>
    );
  }

  const shapes = () => queryClient.getQueryData<TakeoffResponse>(queryKeys.takeoff(pageId))!.shapes;
  const area = shapes().find((s) => s.type === 'polygon')!;
  const line = shapes().find((s) => s.type === 'line')!;
  const partidaOf = (shape: Shape) => conditions.find((c) => c.id === shape.condition_id) as Condition;
  /** The right button at viewport coordinates; returns whether the browser menu was let through. */
  const rightClick = (at: { clientX: number; clientY: number }) => fireEvent.contextMenu(screen.getByTestId('stage'), at);
  return { api, page, queryClient, zoom, Harness, shapes, area, line, conditions, partidaOf, rightClick };
}

const names = (menu: HTMLElement) => Array.from(menu.querySelectorAll('[role^="menuitem"]')).map((item) => item.textContent);

beforeEach(() => {
  resetTakeoffStore();
  resetConditionsStore();
  useToolStore.setState({ tool: 'select' });
  openSheet(pageId);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CanvasContextMenu over a shape', () => {
  it('right-click over an area selects it, goes to Seleccionar and offers hole, its partida and delete', async () => {
    const { Harness, area, partidaOf, rightClick } = await setup();
    render(<Harness />);
    useToolStore.setState({ tool: 'area' });

    expect(rightClick(client(ON_AREA))).toBe(false); // the browser menu is stopped
    const menu = await screen.findByRole('menu', { name: 'Forma' });
    expect(useToolStore.getState().tool).toBe('select');
    expect(useTakeoffStore.getState().selection).toEqual([area.id]);
    expect(names(menu)).toEqual(['Agregar huecoH', `Activar «${partidaOf(area).name}»`, 'EliminarSupr']);
    expect(within(menu).getByRole('menuitem', { name: /Agregar hueco/ })).toHaveFocus();
    expect(within(menu).getByRole('menuitem', { name: /Eliminar/ })).toHaveClass('gw-menu__item--danger');
    expect(within(menu).getByRole('menuitem', { name: /Eliminar/ })).toHaveAttribute('aria-keyshortcuts', 'Delete');
  });

  it('over a line there is no hole, and its partida is not offered once it is the active one', async () => {
    const { Harness, line, partidaOf, rightClick } = await setup();
    useConditionsStore.getState().setActiveCondition(partidaOf(line).id);
    render(<Harness />);
    const [a, b] = line.points;
    rightClick(client({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    const menu = await screen.findByRole('menu', { name: 'Forma' });
    expect(names(menu)).toEqual(['EliminarSupr']);
  });

  it('keeps a selection that already has the shape', async () => {
    const { Harness, area, line, rightClick } = await setup();
    render(<Harness />);
    act(() => setSelection([line.id, area.id]));
    rightClick(client(ON_AREA));
    const menu = await screen.findByRole('menu', { name: 'Forma' });
    expect(useTakeoffStore.getState().selection).toEqual([line.id, area.id]);
    // A hole is for one area at a time.
    expect(names(menu)).not.toContain('Agregar huecoH');
  });

  it('«Eliminar» deletes with the «Deshacer» notice, and «Deshacer» brings the shape back', async () => {
    const user = userEvent.setup();
    const { Harness, area, shapes, rightClick } = await setup();
    render(<Harness />);
    rightClick(client(ON_AREA));
    await user.click(await screen.findByRole('menuitem', { name: /Eliminar/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(shapes().some((s) => s.id === area.id)).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('Forma borrada');

    await act(() => shapeCallsSettled());
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await act(() => shapeCallsSettled());
    await waitFor(() => expect(shapes().some((s) => s.id === area.id)).toBe(true));
  });

  it('«Agregar hueco» turns the hole tool on for that area and says how', async () => {
    const user = userEvent.setup();
    const { Harness, area, rightClick } = await setup();
    render(<Harness />);
    rightClick(client(ON_AREA));
    await user.click(await screen.findByRole('menuitem', { name: /Agregar hueco/ }));
    expect(useToolStore.getState().tool).toBe('backout');
    expect(useTakeoffStore.getState().backoutParentId).toBe(area.id);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(HOLE_HINT);
  });

  it('«Activar» makes the shape\'s partida the active one', async () => {
    const user = userEvent.setup();
    const { Harness, area, partidaOf, rightClick } = await setup();
    render(<Harness />);
    rightClick(client(ON_AREA));
    await user.click(await screen.findByRole('menuitem', { name: /Activar/ }));
    expect(useConditionsStore.getState().activeConditionId).toBe(partidaOf(area).id);
  });

  it('closes for good when its shape goes (an undo), so a redo does not bring it back', async () => {
    const { Harness, area, queryClient, rightClick } = await setup();
    render(<Harness />);
    rightClick(client(ON_AREA));
    await screen.findByRole('menu');
    const key = queryKeys.takeoff(pageId);
    const takeoff = queryClient.getQueryData<TakeoffResponse>(key)!;
    act(() => queryClient.setQueryData(key, { ...takeoff, shapes: takeoff.shapes.filter((s) => s.id !== area.id) }));
    await waitFor(() => expect(useTakeoffStore.getState().contextMenu).toBeNull());
    act(() => queryClient.setQueryData(key, takeoff));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('CanvasContextMenu over an empty spot', () => {
  it('offers undo, redo, fit and the tools, never «Mover»; undo, redo and fit off when they do nothing', async () => {
    const { Harness, rightClick } = await setup();
    render(<Harness />);
    expect(rightClick(EMPTY)).toBe(false);
    const menu = await screen.findByRole('menu', { name: 'Plano' });
    expect(names(menu)).toEqual(['DeshacerCtrl+Z', 'RehacerCtrl+Shift+Z', 'Ajustar', 'SeleccionarEsc']);
    expect(within(menu).getByRole('menuitem', { name: /Deshacer/ })).toBeDisabled();
    expect(within(menu).getByRole('menuitem', { name: /Rehacer/ })).toBeDisabled();
    expect(within(menu).getByRole('menuitem', { name: /Ajustar/ })).toBeDisabled();
    expect(within(menu).getByRole('menuitemradio', { name: /Seleccionar/ })).toHaveAttribute('aria-checked', 'true');
    // The first item that can be used takes the focus.
    expect(within(menu).getByRole('menuitemradio', { name: /Seleccionar/ })).toHaveFocus();
    expect(menu).not.toHaveTextContent(/Mover|Mano/);
  });

  it('«Deshacer» is on after a change and undoes it', async () => {
    const user = userEvent.setup();
    const { Harness, api, line, rightClick } = await setup();
    const batch = vi.spyOn(api, 'shapesBatch');
    render(<Harness />);
    act(() => recordGesture(pageId, { before: [], after: [line] }));
    rightClick(EMPTY);
    const undo = await screen.findByRole('menuitem', { name: /Deshacer/ });
    expect(undo).toBeEnabled();
    await user.click(undo);
    await act(() => shapeCallsSettled());
    expect(batch).toHaveBeenCalledTimes(1);
    expect(useTakeoffStore.getState().history.redo).toHaveLength(1);
  });

  it('«Ajustar» fits the plan when it is zoomed in', async () => {
    const user = userEvent.setup();
    const { Harness, zoom, rightClick } = await setup(2);
    render(<Harness />);
    rightClick(EMPTY);
    await user.click(await screen.findByRole('menuitem', { name: /Ajustar/ }));
    expect(zoom.fit).toHaveBeenCalledTimes(1);
  });

  it('with an active partida offers to measure it, and arms its tool', async () => {
    const user = userEvent.setup();
    const { Harness, conditions, rightClick } = await setup();
    const wall = conditions.find((c) => c.kind === 'linear')!;
    useConditionsStore.getState().setActiveCondition(wall.id);
    render(<Harness />);
    rightClick(EMPTY);
    const measure = await screen.findByRole('menuitemradio', { name: `Medir «${wall.name}»` });
    expect(measure).toHaveAttribute('aria-checked', 'false');
    await user.click(measure);
    expect(useToolStore.getState().tool).toBe('line');
    expect(useTakeoffStore.getState().armedConditionId).toBe(wall.id);
  });

  it('arrows, Home and End move over the items that can be used', async () => {
    const user = userEvent.setup();
    const { Harness, conditions, rightClick } = await setup();
    useConditionsStore.getState().setActiveCondition(conditions.find((c) => c.kind === 'count')!.id);
    render(<Harness />);
    rightClick(EMPTY);
    const select = await screen.findByRole('menuitemradio', { name: /Seleccionar/ });
    const measure = screen.getByRole('menuitemradio', { name: /Medir/ });
    expect(select).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(measure).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(select).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(measure).toHaveFocus();
    await user.keyboard('{Home}');
    expect(select).toHaveFocus();
    await user.keyboard('{End}');
    expect(measure).toHaveFocus();
  });
});

describe('CanvasContextMenu, opening and closing', () => {
  it('Esc closes it, gives the focus back and leaves the selection and the tool alone', async () => {
    const user = userEvent.setup();
    const { Harness, area, rightClick } = await setup();
    render(<Harness />);
    const rail = screen.getByRole('button', { name: 'Riel' });
    rail.focus();
    rightClick(client(ON_AREA));
    expect(await screen.findByRole('menuitem', { name: /Agregar hueco/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(rail).toHaveFocus();
    expect(useTakeoffStore.getState().selection).toEqual([area.id]);
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('Supr inside the menu does not delete behind it', async () => {
    const user = userEvent.setup();
    const { Harness, area, shapes, rightClick } = await setup();
    const onKey = vi.fn();
    window.addEventListener('keydown', onKey);
    render(<Harness />);
    rightClick(client(ON_AREA));
    await screen.findByRole('menu');
    await user.keyboard('{Delete}');
    expect(onKey).not.toHaveBeenCalled();
    expect(shapes().some((s) => s.id === area.id)).toBe(true);
    window.removeEventListener('keydown', onKey);
  });

  it('a click outside, the wheel and a scroll close it', async () => {
    const user = userEvent.setup();
    const { Harness, rightClick } = await setup();
    render(<Harness />);
    rightClick(EMPTY);
    await screen.findByRole('menu');
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    rightClick(EMPTY);
    await screen.findByRole('menu');
    fireEvent.wheel(screen.getByTestId('stage'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    rightClick(EMPTY);
    await screen.findByRole('menu');
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('does not open while a line is being drawn: over a shape it says so, elsewhere the browser keeps its menu', async () => {
    const { Harness, line, partidaOf, rightClick } = await setup();
    render(<Harness />);
    act(() => setChain({ conditionId: partidaOf(line).id, points: [{ x: 0.1, y: 0.1 }] }));
    expect(rightClick(client(ON_AREA))).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent(NO_MENU_WHILE_DRAWING);
    expect(rightClick(EMPTY)).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('the right button off the canvas (the rail) leaves the browser menu', async () => {
    const { Harness } = await setup();
    render(<Harness />);
    expect(fireEvent.contextMenu(screen.getByRole('button', { name: 'Riel' }), EMPTY)).toBe(true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Shift+F10 opens the menu of the selection at its middle; the menu key, the plan menu at the centre', async () => {
    const user = userEvent.setup();
    const { Harness, area } = await setup();
    render(<Harness />);
    act(() => setSelection([area.id]));
    await user.keyboard('{Shift>}{F10}{/Shift}');
    expect(await screen.findByRole('menu', { name: 'Forma' })).toBeInTheDocument();
    const at = useTakeoffStore.getState().contextMenu!;
    expect(at.shapeId).toBe(area.id);
    expect(Number.isFinite(at.clientX) && Number.isFinite(at.clientY)).toBe(true);
    await user.keyboard('{Escape}');

    act(() => setSelection([]));
    fireEvent.keyDown(document.body, { key: 'ContextMenu' });
    expect(await screen.findByRole('menu', { name: 'Plano' })).toBeInTheDocument();
  });

  it('the menu key does nothing while typing in a field', async () => {
    const { Harness } = await setup();
    render(
      <Harness>
        <input aria-label="Nombre" />
      </Harness>,
    );
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Nombre' }), { key: 'ContextMenu' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens right and below the pointer, at the end of the page, like the «⋮» menus', async () => {
    const { Harness } = await setup();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const size = this.classList.contains('gw-overflow__menu') ? { width: 200, height: 150 } : { width: 0, height: 0 };
      return { left: 0, top: 0, right: size.width, bottom: size.height, ...size } as DOMRect;
    });
    const { container } = render(<Harness />);
    fireEvent.contextMenu(screen.getByTestId('stage'), { clientX: 100, clientY: 80 });
    const menu = await screen.findByRole('menu');
    expect(container).not.toContainElement(menu);
    expect(menu).toHaveClass('gw-overflow__menu');
    expect(menu).not.toHaveClass('is-measuring');
    expect(menu).toHaveStyle({ left: '100px', top: '80px' });
  });

  it('near the right and bottom edges it goes upwards and stays inside the window', async () => {
    const { Harness } = await setup();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const size = this.classList.contains('gw-overflow__menu') ? { width: 200, height: 150 } : { width: 0, height: 0 };
      return { left: 0, top: 0, right: size.width, bottom: size.height, ...size } as DOMRect;
    });
    render(<Harness />);
    const x = window.innerWidth - 5;
    const y = window.innerHeight - 5;
    fireEvent.contextMenu(screen.getByTestId('stage'), { clientX: x, clientY: y });
    const menu = await screen.findByRole('menu');
    expect(menu).toHaveStyle({ left: `${window.innerWidth - 200}px`, top: `${y - 150}px` });
  });
});
