import { createContext, useContext, useEffect, useRef } from 'react';
import type { Point } from '../api/types';
import type { FitRect, ScreenPoint } from './fit';

/*
 * Extension point of the plan viewer (FE-05 calibration, FE-07 and FE-08 measuring tools).
 *
 * Drawing: whatever is passed as `children` of <PlanViewer> is rendered in the Konva layer,
 * above the image, inside a group whose origin is the top-left corner of the sheet and whose
 * units are pixels of the fitted plan. A normalized point becomes a node position with
 * `planToFitted(point, fit)`; zoom and scroll are applied by the viewer. Sizes that must
 * not grow with the zoom (stroke widths, handles) are divided by `zoom`, or the stroke uses
 * `strokeScaleEnabled={false}`.
 *
 * Pointer: `usePlanPointer({ onClick, onMove })` gives clicks and movement as normalized
 * points; `clientToPlan` converts the clientX/clientY of any other DOM or Konva event.
 * Both may return a point outside the sheet: check it with `isInsidePlan`.
 *
 * `usePlanView` works in those children (react-konva carries the context into the stage)
 * and in the toolbar and whatever it renders, once the image is loaded.
 */

export type PlanPointerHandlers = {
  /** A click on the canvas that was not a pan. */
  onClick?: (point: Point, event: MouseEvent) => void;
  /** The pointer moving over the canvas: at most once per frame, never while panning. */
  onMove?: (point: Point, event: PointerEvent) => void;
  /**
   * Whether a press at this point belongs to the tool (a shape is under it with Seleccionar):
   * then a drag from it does not pan the plan.
   */
  holds?: (point: Point) => boolean;
};

export type PlanView = {
  /** Rectangle of the whole sheet at zoom 1, in container pixels. Changes when the window resizes. */
  fit: FitRect;
  /** 1 (whole sheet) to 20. */
  zoom: number;
  /** Viewport coordinates of an event to a normalized plan point, with the zoom and scroll of that instant. */
  clientToPlan: (clientX: number, clientY: number) => Point;
  /** The inverse: where a plan point is on the viewport right now, e.g. to place a DOM popover. */
  planToClient: (point: Point) => ScreenPoint;
  /** Prefer `usePlanPointer`. Returns the function that unsubscribes. */
  subscribePointer: (handlers: PlanPointerHandlers) => () => void;
};

export const PlanViewContext = createContext<PlanView | null>(null);

export function usePlanView(): PlanView {
  const view = useContext(PlanViewContext);
  if (!view) throw new Error('usePlanView must be used inside <PlanViewer>');
  return view;
}

/** Receives the clicks and the pointer movement over the plan as normalized points while `enabled`. */
export function usePlanPointer(handlers: PlanPointerHandlers, enabled = true): void {
  const { subscribePointer } = usePlanView();
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    return subscribePointer({
      onClick: (point, event) => latest.current.onClick?.(point, event),
      onMove: (point, event) => latest.current.onMove?.(point, event),
      holds: (point) => latest.current.holds?.(point) ?? false,
    });
  }, [enabled, subscribePointer]);
}
