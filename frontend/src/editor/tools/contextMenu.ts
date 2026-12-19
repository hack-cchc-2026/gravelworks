import type { Point, Shape } from '../../api/types';
import type { ScreenPoint } from '../fit';
import { useToolStore } from '../toolStore';
import { hitTest } from './hitTest';
import type { ToolContext } from './interaction';
import { isDrawing, notify, openContextMenu, setSelection, useTakeoffStore } from './takeoffStore';

/*
 * When the menu of the plan (CanvasContextMenu.tsx) opens, and over what. Plain functions over
 * the stores, like interaction.ts, so the tests can drive them without Konva.
 */

export const NO_MENU_WHILE_DRAWING = 'Termina el dibujo antes de abrir el menú';

type MenuContext = Pick<ToolContext, 'drawables' | 'fit' | 'zoom'>;

/**
 * Right button over the plan. Over a shape: goes to Seleccionar, selects the shape (a selection
 * that already has it is kept) and opens its menu. Over an empty spot: opens the menu of the plan.
 * While a line or an outline is open the menu does not open: over a shape it says so, elsewhere
 * the browser keeps its menu. Returns whether the browser menu must be stopped.
 */
export function contextMenuOnPlan(ctx: MenuContext, point: Point, client: { clientX: number; clientY: number }): boolean {
  const id = hitTest(point, ctx.drawables, ctx.fit, ctx.zoom);
  if (isDrawing()) {
    if (!id) return false;
    notify(NO_MENU_WHILE_DRAWING);
    return true;
  }
  if (id) {
    useToolStore.getState().setTool('select');
    if (!useTakeoffStore.getState().selection.includes(id)) setSelection([id]);
  }
  openContextMenu({ shapeId: id, clientX: client.clientX, clientY: client.clientY });
  return true;
}

/**
 * The menu key or Shift+F10: the menu of the first selected shape, at the middle of the
 * selection, or else the menu of the plan at `centre`. Not while a line or an outline is open.
 * `place` says where a plan point is on the viewport, or `null` if it is not in view.
 */
export function contextMenuFromKeyboard(shapes: Shape[], place: (point: Point) => ScreenPoint | null, centre: ScreenPoint): void {
  if (isDrawing()) return notify(NO_MENU_WHILE_DRAWING);
  const selected = new Set(useTakeoffStore.getState().selection);
  const chosen = shapes.filter((shape) => selected.has(shape.id));
  const target = chosen[0];
  const at = (chosen.length > 0 && place(middleOf(chosen))) || centre;
  openContextMenu({ shapeId: target?.id ?? null, clientX: at.x, clientY: at.y });
}

/** Middle of the box around the points of `shapes`. */
export function middleOf(shapes: Shape[]): Point {
  const points = shapes.flatMap((shape) => shape.points);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}
