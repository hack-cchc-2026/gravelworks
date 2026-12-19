import type { Condition, Point, Shape } from '../../api/types';
import { isInsidePlan } from '../coords';
import type { FitRect } from '../fit';
import type { Tool } from '../toolStore';
import { areaClick, backoutClick, closeOutline, toggleBackout } from './area/areaTool';
import type { Change } from './change';
import type { ShapeCommands } from './commands';
import type { DrawableShape } from './geometry';
import { hitTest, sameScreenSpot } from './hitTest';
import type { Shortcut } from './keys';
import { chainShapes, countShape, extendChain, nextZIndex } from './lineChain';
import {
  dismissNotice,
  isDrawing,
  notify,
  notifyOncePerSheet,
  selectShape,
  setChain,
  setSelection,
  undoChainPoint,
  useTakeoffStore,
} from './takeoffStore';

type TakeoffState = ReturnType<typeof useTakeoffStore.getState>;

/*
 * What a click or a key does on the plan, as plain functions over the tools store and the
 * shape commands: the Konva component only forwards events here (Konva does not draw under
 * jsdom, so this is what the tests drive). The area and hole tools live in area/areaTool.ts.
 */

export const OUTSIDE_SHEET = 'Ese punto está fuera de la hoja';
export const CHOOSE_PARTIDA = 'Elige una partida para medir';

export type ToolContext = {
  tool: Tool;
  pageId: string;
  /** The active partida, or `null`. */
  condition: Condition | null;
  /** Shapes of the sheet, as cached. */
  shapes: Shape[];
  /** The same in drawing order with their colours, for hit-testing. */
  drawables: DrawableShape[];
  fit: FitRect;
  zoom: number;
  commands: ShapeCommands;
  newId?: () => string;
};

export type ClickInfo = { shift: boolean; /** `MouseEvent.detail`: 2 on the second click of a double click. */ clicks: number };

const defaultId = () => crypto.randomUUID();

export function clickOnPlan(ctx: ToolContext, point: Point, click: ClickInfo): void {
  switch (ctx.tool) {
    case 'select':
      return selectClick(ctx, point, click);
    case 'line':
      return lineClick(ctx, point, click);
    case 'count':
      return countClick(ctx, point, click);
    case 'area':
    case 'backout':
      return outlineClick(ctx, point, click);
    default:
  }
}

function outlineClick(ctx: ToolContext, point: Point, click: ClickInfo): void {
  // The first click of a double click already placed the last point: the second one closes.
  if (click.clicks >= 2) return closeOutline(ctx);
  if (!isInsidePlan(point)) return notify(OUTSIDE_SHEET);
  if (ctx.tool === 'area') areaClick(ctx, point);
  else backoutClick(ctx, point);
}

function selectClick(ctx: ToolContext, point: Point, click: ClickInfo): void {
  const id = hitTest(point, ctx.drawables, ctx.fit, ctx.zoom);
  if (id) return selectShape(id, click.shift);
  if (!click.shift) setSelection([]);
  // Once per visit to the sheet: a hint, not a nag on every click.
  if (!ctx.condition) notifyOncePerSheet(CHOOSE_PARTIDA);
}

function lineClick(ctx: ToolContext, point: Point, click: ClickInfo): void {
  // The first click of a double click already placed the last point: the second one finishes.
  if (click.clicks >= 2) return finishChain(ctx);
  if (!isInsidePlan(point)) return notify(OUTSIDE_SHEET);
  const { condition } = ctx;
  if (!condition || condition.kind !== 'linear') return;
  const chain = useTakeoffStore.getState().chain;
  const last = chain && chain.conditionId === condition.id ? chain.points.at(-1) : undefined;
  // A second click on the same spot would be a segment of length zero.
  if (last && sameScreenSpot(last, point, ctx.fit, ctx.zoom)) return;
  setChain(extendChain(chain, condition.id, point));
}

function countClick(ctx: ToolContext, point: Point, click: ClickInfo): void {
  if (click.clicks >= 2) return; // a double click leaves one mark, not two on the same spot
  if (!isInsidePlan(point)) return notify(OUTSIDE_SHEET);
  const { condition } = ctx;
  if (!condition || condition.kind !== 'count') return;
  const shape = countShape(condition.id, point, {
    pageId: ctx.pageId,
    zIndex: nextZIndex(ctx.shapes),
    newId: ctx.newId ?? defaultId,
  });
  void ctx.commands.commit({ before: [], after: [shape] });
}

/** Saves the open line, one `line` per segment, in a single call. A lone point saves nothing. */
export function finishChain(ctx: Pick<ToolContext, 'pageId' | 'shapes' | 'commands' | 'newId'>): void {
  const chain = useTakeoffStore.getState().chain;
  if (!chain) return;
  setChain(null);
  const shapes = chainShapes(chain, { pageId: ctx.pageId, zIndex: nextZIndex(ctx.shapes), newId: ctx.newId ?? defaultId });
  if (shapes.length > 0) void ctx.commands.commit({ before: [], after: shapes });
}

/** Deletes the selected shapes in one call. */
export function deleteSelection(ctx: Pick<ToolContext, 'shapes' | 'commands'>): boolean {
  const selected = new Set(useTakeoffStore.getState().selection);
  if (selected.size === 0) return false;
  const before = ctx.shapes.filter((shape) => selected.has(shape.id));
  setSelection([]);
  if (before.length === 0) return false;
  const change: Change = { before, after: [] };
  const saved = ctx.commands.commit(change);
  // The same undo as Ctrl+Z, once the delete is saved, and only while it is still the last step:
  // a delete that failed is not in the history, and must not undo the gesture before it.
  const isLastStep = (state: TakeoffState) => !isDrawing(state) && state.history.undo.at(-1) === change;
  notify(before.length === 1 ? 'Forma borrada' : `${before.length} formas borradas`, 'info', {
    label: 'Deshacer',
    run: () =>
      void saved.then(() => {
        if (isLastStep(useTakeoffStore.getState())) return ctx.commands.undo();
      }),
  });
  // A message with an action is always shown anew, so this is its id.
  const id = useTakeoffStore.getState().notice?.id;
  if (id === undefined) return true;
  // Once saved, the message goes as soon as the delete stops being the last step (an undo, a new
  // gesture, a line or an outline started), so «Deshacer» is never shown when it would do nothing.
  void saved.then(() => {
    const stale = (state: TakeoffState) => state.notice?.id !== id || !isLastStep(state);
    if (stale(useTakeoffStore.getState())) return dismissNotice(id);
    const unsubscribe = useTakeoffStore.subscribe((state) => {
      if (!stale(state)) return;
      unsubscribe();
      dismissNotice(id);
    });
  });
  return true;
}

/** A shortcut on the plan. Returns whether it was used (then the browser default is stopped). */
export function keyOnPlan(ctx: ToolContext, shortcut: Shortcut): boolean {
  switch (shortcut) {
    case 'undo':
      void ctx.commands.undo();
      return true;
    case 'redo':
      void ctx.commands.redo();
      return true;
    case 'backspace':
      if (undoChainPoint()) return true;
      return deleteSelection(ctx);
    case 'delete':
      return deleteSelection(ctx);
    case 'escape':
      // The viewer already goes back to Seleccionar (useViewerKeys), which drops an open
      // outline (behaviour.ts); here the selection goes.
      setSelection([]);
      return false;
    case 'hole':
      return toggleBackout(ctx);
    default:
      return false;
  }
}
