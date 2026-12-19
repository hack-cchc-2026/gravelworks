import type { Point, Shape } from '../../../api/types';
import { useToolStore } from '../../toolStore';
import { hitTest, sameScreenSpot } from '../hitTest';
import type { ToolContext } from '../interaction';
import { nextZIndex } from '../lineChain';
import {
  closeAreaMenu,
  isDrawing,
  notify,
  openAreaMenu,
  setBackoutParent,
  setOutline,
  setSelection,
  useTakeoffStore,
} from '../takeoffStore';
import { areaShape, withBackout, type OutlineDraft } from './draft';
import {
  closesOutline,
  holeEdgeProblem,
  holePointProblem,
  holeProblem,
  isSimpleRing,
  MIN_POINTS,
  newEdgeCrosses,
  shapeRings,
  type HoleProblem,
} from './outline';

/*
 * The area tool and the hole tool (FE-08), as plain functions over the tools store and the
 * shape commands, like the line and count tools in interaction.ts. An outline is drawn point
 * by point; a click less than 5 px from the first point (3 points or more) or a double click
 * closes it. Closing an area saves a `polygon`; closing a hole saves its area with the hole
 * added to `meta.backouts`. Each is one call and one step of undo.
 */

export const SELF_CROSSING = 'El contorno no puede cruzarse';
export const AREA_TOO_FEW = 'Un área necesita al menos 3 puntos';
export const HOLE_TOO_FEW = 'Un hueco necesita al menos 3 puntos';
export const HOLE_OUTSIDE = 'El hueco tiene que quedar dentro del área';
export const HOLE_OVERLAP = 'El hueco no puede cruzar otro hueco';
export const HOLE_HINT = 'Dibuja el hueco dentro del área y ciérralo en el primer punto o con doble clic';
export const NO_MENU_WHILE_DRAWING = 'Termina el dibujo antes de abrir el menú';

type OutlineContext = Pick<ToolContext, 'pageId' | 'condition' | 'shapes' | 'fit' | 'zoom' | 'commands' | 'newId'>;

const defaultId = () => crypto.randomUUID();

/** The area that gets the hole: the one chosen for the hole tool, if it is still on the sheet. */
export function backoutParent(shapes: Shape[]): Shape | null {
  const id = useTakeoffStore.getState().backoutParentId;
  return shapes.find((shape) => shape.id === id && shape.type === 'polygon') ?? null;
}

/** A click of the area tool, inside the sheet. */
export function areaClick(ctx: OutlineContext, point: Point): void {
  const { condition } = ctx;
  if (!condition || condition.kind !== 'area') return;
  const current = useTakeoffStore.getState().outline;
  const draft: OutlineDraft =
    current?.kind === 'area' && current.conditionId === condition.id
      ? current
      : { kind: 'area', conditionId: condition.id, points: [] };
  addPoint(ctx, draft, point, null);
}

/** A click of the hole tool, inside the sheet: every point and edge must stay inside the area. */
export function backoutClick(ctx: OutlineContext, point: Point): void {
  const parent = backoutParent(ctx.shapes);
  if (!parent) return;
  const current = useTakeoffStore.getState().outline;
  const draft: OutlineDraft =
    current?.kind === 'backout' && current.parentId === parent.id ? current : { kind: 'backout', parentId: parent.id, points: [] };
  addPoint(ctx, draft, point, shapeRings(parent));
}

function addPoint(ctx: OutlineContext, draft: OutlineDraft, point: Point, parentRings: Point[][] | null): void {
  const { points } = draft;
  if (closesOutline(points, point, ctx.fit, ctx.zoom)) {
    setOutline(draft);
    return closeOutline(ctx);
  }
  const last = points.at(-1);
  // A second click on the same spot would be an edge of length zero.
  if (last && sameScreenSpot(last, point, ctx.fit, ctx.zoom)) return;
  if (parentRings) {
    const problem = holePointProblem(point, parentRings) ?? (last ? holeEdgeProblem(last, point, parentRings) : null);
    if (problem) return notify(holeMessage(problem));
  }
  if (newEdgeCrosses(points, point)) return notify(SELF_CROSSING);
  setOutline({ ...draft, points: [...points, point] });
}

const holeMessage = (problem: HoleProblem) => (problem === 'overlap' ? HOLE_OVERLAP : HOLE_OUTSIDE);

/**
 * Closes the open outline (a click on the first point, or a double click) and saves it. An
 * outline that cannot be saved stays open with a notice, so it can be fixed with Retroceso.
 */
export function closeOutline(ctx: OutlineContext): void {
  const draft = useTakeoffStore.getState().outline;
  if (!draft) return;
  if (draft.points.length < MIN_POINTS) return notify(draft.kind === 'area' ? AREA_TOO_FEW : HOLE_TOO_FEW);
  if (!isSimpleRing(draft.points)) return notify(SELF_CROSSING);

  if (draft.kind === 'area') {
    setOutline(null);
    const shape = areaShape(draft.conditionId, draft.points, {
      pageId: ctx.pageId,
      zIndex: nextZIndex(ctx.shapes),
      newId: ctx.newId ?? defaultId,
    });
    void ctx.commands.commit({ before: [], after: [shape] });
    return;
  }

  const parent = ctx.shapes.find((shape) => shape.id === draft.parentId && shape.type === 'polygon');
  if (!parent) return setOutline(null);
  const problem = holeProblem(draft.points, shapeRings(parent));
  if (problem) return notify(holeMessage(problem));
  setOutline(null);
  void ctx.commands.commit({ before: [parent], after: [withBackout(parent, draft.points)] });
  leaveBackout(parent.id);
}

/** The hole tool on, for `area`. */
export function startBackout(area: Shape): void {
  if (area.type !== 'polygon') return;
  closeAreaMenu();
  setBackoutParent(area.id);
  useToolStore.getState().setTool('backout');
  notify(HOLE_HINT);
}

/** Back to Seleccionar with the area selected (another hole is one H away). */
export function leaveBackout(areaId: string): void {
  setSelection([areaId]);
  useToolStore.getState().setTool('select');
}

/** H: with one area selected, draws a hole in it; while drawing a hole, goes back. */
export function toggleBackout(ctx: Pick<ToolContext, 'tool' | 'shapes'>): boolean {
  if (ctx.tool === 'backout') {
    const parent = useTakeoffStore.getState().backoutParentId;
    if (parent) leaveBackout(parent);
    else useToolStore.getState().setTool('select');
    return true;
  }
  if (ctx.tool !== 'select') return false;
  const selection = useTakeoffStore.getState().selection;
  if (selection.length !== 1) return false;
  const area = ctx.shapes.find((shape) => shape.id === selection[0] && shape.type === 'polygon');
  if (!area) return false;
  startBackout(area);
  return true;
}

/**
 * Right button over the plan: over an area it goes to Seleccionar, selects the area and opens
 * its menu (the browser's menu stays everywhere else). Not while a line or an outline is open.
 * Returns whether the event was used.
 */
export function contextMenuOnPlan(
  ctx: Pick<ToolContext, 'shapes' | 'drawables' | 'fit' | 'zoom'>,
  point: Point,
  client: { clientX: number; clientY: number },
): boolean {
  const id = hitTest(point, ctx.drawables, ctx.fit, ctx.zoom);
  const area = id ? ctx.shapes.find((shape) => shape.id === id && shape.type === 'polygon') : undefined;
  if (!area) return false;
  if (isDrawing()) {
    notify(NO_MENU_WHILE_DRAWING);
    return true;
  }
  useToolStore.getState().setTool('select');
  setSelection([area.id]);
  openAreaMenu({ shapeId: area.id, clientX: client.clientX, clientY: client.clientY });
  return true;
}
