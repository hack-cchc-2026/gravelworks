import type { Group as KonvaGroup } from 'konva/lib/Group';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Group, Image as KonvaImage, Layer, Stage } from 'react-konva';
import type { Point } from '../api/types';
import type { NormRect } from './contentBox';
import { planToScreen, screenToPlan } from './coords';
import { fitPlan, type ScreenPoint, type Size } from './fit';
import { createScrollTracker } from './scrollTracker';
import { useToolStore } from './toolStore';
import { useViewerKeys } from './useViewerKeys';
import { PlanViewContext, type PlanPointerHandlers, type PlanView } from './viewContext';
import {
  clampZoom,
  rectScroll,
  rectZoom,
  refitScroll,
  refitZoom,
  scrollRange,
  wheelDeltaPx,
  wheelZoomFactor,
  ZOOM_BUTTON_STEP,
  ZOOM_MIN,
  zoomAt,
} from './zoom';
import { PlanZoomContext, type PlanZoom } from './zoomContext';

type Props = {
  image: HTMLImageElement;
  /** Size of the original image, in pixels. */
  imageWidth: number;
  imageHeight: number;
  /** Accessible name of the canvas. */
  label: string;
  /** The wheel zooms the plan over it; Ctrl/Cmd + wheel anywhere over this element (the viewer with its floating controls). */
  wheelArea: RefObject<HTMLElement | null>;
  /** DOM rendered over the canvas, inside the view and zoom contexts: the toolbar (its zoom pill is ToolbarZoom) and what it opens. */
  overlay?: ReactNode;
  /**
   * What «Ajustar» and the first view frame, with its margin (contentBox.ts): the measurements
   * or the ink of the sheet. Null frames the whole sheet; undefined while it is not known yet
   * (the measurements are loading), and the first view waits for it.
   */
  contentBox?: NormRect | null;
  /** Konva nodes drawn over the image, in pixels of the fitted plan (see viewContext.ts). */
  children?: ReactNode;
};

/**
 * What the view follows when the canvas changes size: the content («Ajustar» and the first
 * view), the whole sheet («Ver hoja completa»), or the person's own zoom and scroll.
 */
type ViewMode = 'content' | 'sheet' | 'free';

const EMPTY: Size = { width: 0, height: 0 };
/** A drag from an empty spot pans once the pointer has moved this far; less is a click. */
const PAN_THRESHOLD_PX = 4;
const sameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Size of the stage: the visible area in whole pixels, never more than the container.
 * A stage rounded up would overflow the container and bring scrollbars at zoom 1.
 */
function stageSize(el: HTMLElement, outer: Size): Size {
  return {
    width: Math.floor(Math.min(el.clientWidth, outer.width)),
    height: Math.floor(Math.min(el.clientHeight, outer.height)),
  };
}

/** Viewport coordinates to coordinates of the visible area of the scroll container. */
function toContainer(el: HTMLElement, clientX: number, clientY: number): ScreenPoint {
  const rect = el.getBoundingClientRect();
  return { x: clientX - rect.left - el.clientLeft, y: clientY - rect.top - el.clientTop };
}

/**
 * The sheet on a Konva stage with zoom and pan.
 *
 * A native scroll container holds a box of container × zoom, which gives real scrollbars
 * and wheel scrolling. The stage has the size of the visible area and stays pinned to it
 * (sticky); what moves is the group inside, placed at -scroll and scaled by the zoom.
 * That transform and the size of the box are written directly, not through React state,
 * so the box, the scroll offset and the canvas change in the same frame.
 *
 * The view's scroll goes past the native one: a drag can take an edge of the sheet as far as
 * the middle of the visible area (scrollRange with the fit), so panning works at the fitted zoom
 * too. The part the scroll container cannot hold is kept in `over` and added wherever the
 * scroll is read.
 */
export function PlanCanvas({ image, imageWidth, imageHeight, label, wheelArea, overlay, contentBox, children }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<KonvaGroup | null>(null);

  /** Outer size of the scroll container: what the sheet is fitted to. */
  const [container, setContainer] = useState<Size>(EMPTY);
  /** The same minus the scrollbars: the size of the stage. */
  const [visible, setVisible] = useState<Size>(EMPTY);
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const [dragging, setDragging] = useState(false);

  const tool = useToolStore((state) => state.tool);
  const { spaceHeld } = useViewerKeys();
  const panMode = tool === 'pan' || spaceHeld;

  const fit = useMemo(
    () => fitPlan(container, { width: imageWidth, height: imageHeight }),
    [container, imageWidth, imageHeight],
  );

  // What the event handlers read: they act between renders. `scroll` is the last offset seen
  // while the canvas still had the size of `container`: once it grows, the browser clamps the
  // offset to the old box before the refit runs, and that clamped offset is not the person's view.
  const live = useRef({
    zoom: ZOOM_MIN,
    container: EMPTY,
    fit,
    panMode,
    scroll: { x: 0, y: 0 } as ScreenPoint,
    mode: 'content' as ViewMode,
    content: contentBox,
  });
  /** The first view frames the content once it is known; later changes of it do not move the view. */
  const framedFirst = useRef(false);
  const [tracker] = useState(createScrollTracker);
  const [listeners] = useState(() => new Set<PlanPointerHandlers>());
  /** The part of the view's scroll beyond the native range: see scrollRange. */
  const over = useRef<ScreenPoint>({ x: 0, y: 0 });

  /** The view's scroll: the native offset plus what lies beyond it. */
  const readView = useCallback(
    (el: HTMLElement): ScreenPoint => {
      const native = tracker.read(el);
      return { x: native.x + over.current.x, y: native.y + over.current.y };
    },
    [tracker],
  );

  /**
   * Sets the view's scroll, clamped to the content plus the play of a drag: the scroll
   * container takes what it can and `over` keeps the rest. Returns the scroll that took effect.
   */
  const writeView = useCallback(
    (el: HTMLElement, target: ScreenPoint): ScreenPoint => {
      const visible = { width: el.clientWidth, height: el.clientHeight };
      const range = scrollRange(live.current.container, visible, live.current.zoom, live.current.fit);
      const want = { x: clamp(target.x, range.x.min, range.x.max), y: clamp(target.y, range.y.min, range.y.max) };
      const native = tracker.write(el, want);
      over.current = { x: want.x - native.x, y: want.y - native.y };
      return want;
    },
    [tracker],
  );

  useLayoutEffect(() => {
    live.current.fit = fit;
    live.current.panMode = panMode;
    live.current.content = contentBox;
  });

  /** Moves the Konva group to the current scroll and zoom. */
  const syncStage = useCallback(() => {
    const el = scrollRef.current;
    const group = groupRef.current;
    if (!el || !group) return;
    const scroll = readView(el);
    const rect = el.getBoundingClientRect();
    if (sameSize({ width: rect.width, height: rect.height }, live.current.container)) live.current.scroll = scroll;
    group.setAttrs({ x: -scroll.x, y: -scroll.y, scaleX: live.current.zoom, scaleY: live.current.zoom });
    group.getLayer()?.batchDraw();
  }, [readView]);

  const attachGroup = useCallback(
    (node: KonvaGroup | null) => {
      groupRef.current = node;
      if (node) syncStage();
    },
    [syncStage],
  );

  /** Changes the zoom around `anchor` (visible-area pixels); without it, around the centre. */
  const zoomTo = useCallback(
    (target: number, anchor?: ScreenPoint) => {
      const el = scrollRef.current;
      const box = boxRef.current;
      const size = live.current.container;
      if (!el || !box || size.width <= 0 || size.height <= 0) return;
      const current = { zoom: live.current.zoom, scroll: readView(el) };
      const nextZoom = clampZoom(target);
      if (nextZoom === current.zoom) return;
      // The box changes first: otherwise the browser clamps the new scroll to the old range.
      box.style.width = `${size.width * nextZoom}px`;
      box.style.height = `${size.height * nextZoom}px`;
      // Reading the client size lays out the new content, with or without scrollbars.
      const area = { width: el.clientWidth, height: el.clientHeight };
      const pointer = anchor ?? { x: area.width / 2, y: area.height / 2 };
      const next = zoomAt(current, pointer, nextZoom, size, area, live.current.fit);
      live.current.zoom = next.zoom;
      writeView(el, next.scroll);
      syncStage();
      setZoom(next.zoom);
      // Scrollbars may have appeared or gone: the stage follows without waiting for the observer.
      const inner = stageSize(el, size);
      setVisible((previous) => (sameSize(previous, inner) ? previous : inner));
    },
    [syncStage, readView, writeView],
  );

  /**
   * Frames a rectangle of the sheet (normalized) in the free area, or the whole sheet without one.
   * Written like zoomTo: the box first, then the scroll, so the browser does not clamp it.
   */
  const frameRect = useCallback(
    (rect: NormRect | null | undefined, size: Size) => {
      const el = scrollRef.current;
      const box = boxRef.current;
      if (!el || !box || size.width <= 0 || size.height <= 0) return;
      const fitted = fitPlan(size, { width: imageWidth, height: imageHeight });
      const nextZoom = rect ? rectZoom(rect, fitted, size) : ZOOM_MIN;
      box.style.width = `${size.width * nextZoom}px`;
      box.style.height = `${size.height * nextZoom}px`;
      const area = { width: el.clientWidth, height: el.clientHeight };
      const scroll = rect ? rectScroll(rect, fitted, nextZoom, size, area) : { x: 0, y: 0 };
      live.current.zoom = nextZoom;
      live.current.scroll = writeView(el, scroll);
      syncStage();
      setZoom(nextZoom);
      const inner = stageSize(el, size);
      setVisible((previous) => (sameSize(previous, inner) ? previous : inner));
    },
    [imageWidth, imageHeight, syncStage, writeView],
  );

  // A new container size (window, side panel, assistant) refits the sheet. At «Ajustar» the
  // view stays fitted; zoomed in, the person's view is kept: same size on screen, same centre.
  useLayoutEffect(() => {
    const previous = live.current.container;
    live.current.container = container;
    const el = scrollRef.current;
    const box = boxRef.current;
    if (!el || !box) return;
    // Framing the content, and the content is known: frame it again in the new size.
    if (live.current.mode === 'content' && live.current.content !== undefined && container.width > 0) {
      framedFirst.current = true;
      frameRect(live.current.content, container);
      return;
    }
    const image = { width: imageWidth, height: imageHeight };
    const zoomed = live.current.zoom > ZOOM_MIN && previous.width > 0 && previous.height > 0;
    const before = zoomed ? fitPlan(previous, image) : null;
    const after = fitPlan(container, image);
    // Not the element's offset: a wider canvas has already clamped it to the old box.
    const view = { zoom: live.current.zoom, scroll: live.current.scroll };
    const nextZoom = before ? refitZoom(view.zoom, before, after) : live.current.zoom;
    box.style.width = `${container.width * nextZoom}px`;
    box.style.height = `${container.height * nextZoom}px`;
    if (before) {
      // Reading the client size lays out the new box. The scrollbars, there before and after
      // when zoomed in, take the same room from the old visible area as from the new one.
      const visible = { width: el.clientWidth, height: el.clientHeight };
      const bars = { width: container.width - visible.width, height: container.height - visible.height };
      const scroll = refitScroll(
        view,
        { fit: before, visible: { width: previous.width - bars.width, height: previous.height - bars.height } },
        nextZoom,
        { fit: after, container, visible },
        true,
      );
      live.current.zoom = nextZoom;
      writeView(el, scroll);
      setZoom(nextZoom);
      const inner = stageSize(el, container);
      setVisible((current) => (sameSize(current, inner) ? current : inner));
    } else if (over.current.x !== 0 || over.current.y !== 0) {
      // Panned past the edges: the same view, within the play of the new size.
      writeView(el, readView(el));
    }
    syncStage();
  }, [container, imageWidth, imageHeight, syncStage, readView, writeView, frameRect]);

  // The first view: the content as soon as it is known, unless the person moved the view already.
  useLayoutEffect(() => {
    if (contentBox === undefined || framedFirst.current) return;
    framedFirst.current = true;
    if (live.current.mode === 'content') frameRect(contentBox, live.current.container);
  }, [contentBox, frameRect]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      // The outer size keeps its fraction of a pixel (display scaling leaves them): a box
      // rounded up would overflow the container and show scrollbars at zoom 1.
      const rect = el.getBoundingClientRect();
      const outer = { width: rect.width, height: rect.height };
      const inner = stageSize(el, outer);
      setContainer((previous) => (sameSize(previous, outer) ? previous : outer));
      setVisible((previous) => (sameSize(previous, inner) ? previous : inner));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The wheel over the plan only zooms, around the pointer: it never scrolls the plan (moving
  // it is dragging), whatever the direction, Shift or a trackpad's sideways delta. Ctrl/Cmd +
  // wheel (a trackpad pinch) zooms the same way, over the floating controls too, so the browser
  // never zooms the page. Elsewhere over the controls the wheel is theirs (a list that scrolls).
  // The listener cannot be passive: it has to cancel the browser's own scroll and zoom.
  useEffect(() => {
    const area = wheelArea.current;
    if (!area) return undefined;
    const onWheel = (event: WheelEvent) => {
      const el = scrollRef.current;
      if (!el) return;
      const overPlan = event.target instanceof Node && el.contains(event.target);
      if (!overPlan && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      live.current.mode = 'free';
      const factor = wheelZoomFactor(wheelDeltaPx(event, el.clientHeight));
      if (factor === 1) return;
      zoomTo(live.current.zoom * factor, toContainer(el, event.clientX, event.clientY));
    };
    area.addEventListener('wheel', onWheel, { passive: false });
    return () => area.removeEventListener('wheel', onWheel);
  }, [wheelArea, zoomTo]);

  const clientToPlan = useCallback(
    (clientX: number, clientY: number): Point => {
      const el = scrollRef.current;
      if (!el) return { x: Number.NaN, y: Number.NaN };
      const scroll = readView(el);
      const stagePos = { x: -scroll.x, y: -scroll.y };
      return screenToPlan(toContainer(el, clientX, clientY), stagePos, live.current.zoom, live.current.fit);
    },
    [readView],
  );

  const planToClient = useCallback(
    (point: Point): ScreenPoint => {
      const el = scrollRef.current;
      if (!el) return { x: Number.NaN, y: Number.NaN };
      const scroll = readView(el);
      const stagePos = { x: -scroll.x, y: -scroll.y };
      const inside = planToScreen(point, stagePos, live.current.zoom, live.current.fit);
      const rect = el.getBoundingClientRect();
      return { x: inside.x + rect.left + el.clientLeft, y: inside.y + rect.top + el.clientTop };
    },
    [readView],
  );

  const subscribePointer = useCallback(
    (handlers: PlanPointerHandlers) => {
      listeners.add(handlers);
      return () => {
        listeners.delete(handlers);
      };
    },
    [listeners],
  );

  // Pointer. Movement is handled once per frame, whatever the rate of the events.
  // A drag pans: from an empty spot with Seleccionar (it starts once the pointer has moved a few
  // pixels, so a click is still a click), with the space bar held, or with the middle button.
  // `moving` is false while a drag from an empty spot has not passed that threshold yet.
  const drag = useRef<{ client: ScreenPoint; scroll: ScreenPoint; moving: boolean } | null>(null);
  const clickWasDrag = useRef(false);
  const lastMove = useRef<PointerEvent | null>(null);
  const frame = useRef(0);

  const flushMove = useCallback(() => {
    frame.current = 0;
    const event = lastMove.current;
    const el = scrollRef.current;
    lastMove.current = null;
    if (!event || !el) return;
    // A pending drag whose button is no longer down (its release was missed) is no drag.
    if (drag.current && !drag.current.moving && event.buttons === 0) drag.current = null;
    if (drag.current && !drag.current.moving) {
      const moved = Math.hypot(event.clientX - drag.current.client.x, event.clientY - drag.current.client.y);
      if (moved >= PAN_THRESHOLD_PX) {
        drag.current.moving = true;
        clickWasDrag.current = true;
        live.current.mode = 'free';
        setDragging(true);
      }
    }
    if (drag.current?.moving) {
      // Panning writes the view's scroll, which keeps it inside the content plus the play.
      writeView(el, {
        x: drag.current.scroll.x - (event.clientX - drag.current.client.x),
        y: drag.current.scroll.y - (event.clientY - drag.current.client.y),
      });
      syncStage();
    } else if (!live.current.panMode && listeners.size > 0) {
      const point = clientToPlan(event.clientX, event.clientY);
      listeners.forEach((handlers) => handlers.onMove?.(point, event));
    }
  }, [clientToPlan, listeners, syncStage, writeView]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    clickWasDrag.current = false;
    if (!el) return;
    const middle = event.button === 1;
    // The middle button would start the browser's autoscroll.
    if (middle) event.preventDefault();
    const held = middle || (panMode && event.button === 0);
    const fromEmptySpot =
      !held &&
      event.button === 0 &&
      !event.shiftKey &&
      tool === 'select' &&
      ![...listeners].some((handlers) => handlers.holds?.(clientToPlan(event.clientX, event.clientY)));
    if (!held && !fromEmptySpot) return;
    drag.current = { client: { x: event.clientX, y: event.clientY }, scroll: readView(el), moving: held };
    // Capture keeps the drag when the pointer leaves the stage. The browser may refuse it (a
    // pointer it no longer counts as active): the drag still works while over the stage.
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      console.warn('pointer capture refused', error);
    }
    if (held) {
      clickWasDrag.current = true;
      live.current.mode = 'free';
      setDragging(true);
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    lastMove.current = event.nativeEvent;
    if (!frame.current) frame.current = requestAnimationFrame(flushMove);
  };

  const endDrag = () => {
    if (!drag.current) return;
    if (frame.current) {
      cancelAnimationFrame(frame.current);
      flushMove(); // the movement that was still waiting for its frame
    }
    const wasMoving = drag.current.moving;
    drag.current = null;
    if (wasMoving) setDragging(false);
  };

  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (drag.current && !drag.current.moving) drag.current = null;
    // The click that ends a pan is not a click on the plan.
    if (clickWasDrag.current || panMode || event.button !== 0) return;
    const point = clientToPlan(event.clientX, event.clientY);
    listeners.forEach((handlers) => handlers.onClick?.(point, event.nativeEvent));
  };

  const view = useMemo<PlanView>(
    () => ({ fit, zoom, clientToPlan, planToClient, subscribePointer }),
    [fit, zoom, clientToPlan, planToClient, subscribePointer],
  );

  // The zoom buttons live in the overlay: see ToolbarZoom.
  const zoomControls = useMemo<PlanZoom>(
    () => ({
      zoom,
      zoomIn: () => {
        live.current.mode = 'free';
        zoomTo(live.current.zoom * ZOOM_BUTTON_STEP);
      },
      zoomOut: () => {
        live.current.mode = 'free';
        zoomTo(live.current.zoom / ZOOM_BUTTON_STEP);
      },
      fit: () => {
        live.current.mode = 'content';
        frameRect(live.current.content, live.current.container);
      },
      fitSheet: () => {
        live.current.mode = 'sheet';
        frameRect(null, live.current.container);
      },
      centerOn: (point) => {
        live.current.mode = 'free';
        const size = 0.18;
        frameRect({ x: point.x - size / 2, y: point.y - size / 2, width: size, height: size }, live.current.container);
      },
    }),
    [zoom, zoomTo, frameRect],
  );

  // No stage without a size: Konva needs a real canvas, and a test environment has neither.
  const ready = visible.width > 0 && visible.height > 0 && fit.width > 0;

  return (
    <PlanViewContext.Provider value={view}>
      <div className="gw-viewer__scroll" ref={scrollRef} onScroll={syncStage}>
        <div className="gw-viewer__content" ref={boxRef}>
          <div
            className="gw-viewer__stage"
            role="img"
            aria-label={label}
            data-mode={dragging ? 'panning' : panMode ? 'pan' : 'select'}
            style={{ width: visible.width, height: visible.height }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onClick={onClick}
          >
            {ready && (
              <Stage width={visible.width} height={visible.height}>
                {/* One layer for the image and for what the tools draw over it. */}
                <Layer>
                  {/* Scroll and zoom: position and scale are set in syncStage, never as props. */}
                  <Group ref={attachGroup}>
                    {/* Origin at the top-left corner of the sheet, in pixels of the fitted plan. */}
                    <Group x={fit.offset.x} y={fit.offset.y}>
                      <KonvaImage
                        image={image}
                        width={fit.width}
                        height={fit.height}
                        listening={false}
                        perfectDrawEnabled={false}
                      />
                      {children}
                    </Group>
                  </Group>
                </Layer>
              </Stage>
            )}
          </div>
        </div>
      </div>
      <PlanZoomContext.Provider value={zoomControls}>{overlay}</PlanZoomContext.Provider>
    </PlanViewContext.Provider>
  );
}
