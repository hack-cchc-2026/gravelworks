import type { Group as KonvaGroup } from 'konva/lib/Group';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Circle, Group, Line, Path } from 'react-konva';
import type { Page, Point, Shape } from '../../api/types';
import { useActiveCondition, useConditions } from '../../conditions/queries';
import { planToFitted } from '../coords';
import type { FitRect } from '../fit';
import { useToolStore } from '../toolStore';
import { usePlanPointer, usePlanView } from '../viewContext';
import { contextMenuOnPlan } from './area/areaTool';
import { OutlinePreview } from './area/OutlinePreview';
import { isDrawingTool } from './arming';
import { useTakeoffBehaviour } from './behaviour';
import { useShapeCommands } from './commands';
import {
  bezierPoints,
  COUNT_RADIUS_PX,
  drawableShapes,
  flatPoints,
  LINE_WIDTH_PX,
  polygonRings,
  ringsToPathData,
  screenPx,
  type DrawableShape,
} from './geometry';
import { hitTest } from './hitTest';
import { clickOnPlan, type ToolContext } from './interaction';
import { usePageShapes } from './queries';
import { useTakeoffStore } from './takeoffStore';
import './tools.css';

const NO_SHAPES: Shape[] = [];

/** Selection outline and handles, in screen pixels. */
const SELECTION_WIDTH_PX = 2;
const HANDLE_RADIUS_PX = 5;
const RUBBER_DASH_PX = [6, 4];

/**
 * Colours of the tools chrome, read from the design tokens at runtime. The fallbacks are
 * the token values, only for environments without the stylesheet (tests).
 */
function tokenColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/**
 * The measuring tools over the plan (child of the viewer's canvas): the tool is armed from
 * the conditions panel (arming.ts), this turns clicks and keys into gestures (see interaction.ts) and draws the
 * line being drawn and the selection. The shapes themselves are drawn by ShapesLayer.
 */
export function TakeoffTools({ page }: { page: Page }) {
  const { fit, zoom, clientToPlan } = usePlanView();
  const tool = useToolStore((state) => state.tool);
  const condition = useActiveCondition(page.project_id);
  const shapes = usePageShapes(page.id).data ?? NO_SHAPES;
  const conditions = useConditions(page.project_id).data;
  const drawables = useMemo(() => drawableShapes(shapes, conditions ?? []), [shapes, conditions]);
  const commands = useShapeCommands(page.id, page.project_id);
  const chain = useTakeoffStore((state) => state.chain);
  const outline = useTakeoffStore((state) => state.outline);
  const backoutParentId = useTakeoffStore((state) => state.backoutParentId);
  const selection = useTakeoffStore((state) => state.selection);
  const [pointer, setPointer] = useState<Point | null>(null);
  const groupRef = useRef<KonvaGroup | null>(null);

  const ctx: ToolContext = { tool, pageId: page.id, condition, shapes, drawables, fit, zoom, commands };
  const latest = useRef(ctx);
  useLayoutEffect(() => {
    latest.current = ctx;
  });

  useTakeoffBehaviour(page.id, latest, shapes);

  usePlanPointer({
    onClick: (point, event) => {
      clickOnPlan(latest.current, point, { shift: event.shiftKey, clicks: event.detail });
      // The rubber band of a new line starts at the click, not where the last line ended.
      setPointer(point);
    },
    onMove: (point) => {
      const { chain: open, outline: drawing } = useTakeoffStore.getState();
      if (open || drawing) setPointer(point);
    },
    // With Seleccionar, a press over a shape is the shape's: the plan does not pan from it.
    holds: (point) => {
      const current = latest.current;
      return current.tool === 'select' && hitTest(point, current.drawables, current.fit, current.zoom) !== null;
    },
  });

  // The right button over an area opens its menu (area/AreaMenu.tsx).
  useEffect(() => {
    const container = groupRef.current?.getStage()?.container();
    if (!container) return undefined;
    const onContextMenu = (event: MouseEvent) => {
      const point = clientToPlan(event.clientX, event.clientY);
      if (contextMenuOnPlan(latest.current, point, event)) event.preventDefault();
    };
    container.addEventListener('contextmenu', onContextMenu);
    return () => container.removeEventListener('contextmenu', onContextMenu);
  }, [clientToPlan]);

  // Crosshair while a drawing tool is armed (the viewer keeps its own cursor while panning).
  useEffect(() => {
    const container = groupRef.current?.getStage()?.container();
    container?.classList.toggle('gw-takeoff--drawing', isDrawingTool(tool));
  }, [tool]);

  const colors = useMemo(
    () => ({ accent: tokenColor('--color-accent', '#f5a524'), surface: tokenColor('--color-surface', '#ffffff') }),
    [],
  );
  // While a hole is drawn, its area shows as selected.
  const selected = useMemo(() => {
    const ids = new Set(tool === 'backout' && backoutParentId ? [backoutParentId] : selection);
    return drawables.filter((item) => ids.has(item.shape.id));
  }, [drawables, selection, tool, backoutParentId]);
  const outlineColor =
    outline?.kind === 'area'
      ? outline.conditionId === condition?.id
        ? condition.color
        : null
      : outline
        ? (drawables.find((item) => item.shape.id === outline.parentId)?.color ?? null)
        : null;

  return (
    <Group ref={groupRef} listening={false}>
      {selected.map((item) => (
        <SelectionMark key={item.shape.id} item={item} fit={fit} zoom={zoom} colors={colors} />
      ))}
      {chain && condition && chain.conditionId === condition.id && (
        <ChainPreview points={chain.points} pointer={pointer} color={condition.color} fit={fit} zoom={zoom} />
      )}
      {outline && outlineColor && (
        <OutlinePreview
          points={outline.points}
          pointer={pointer}
          color={outlineColor}
          hole={outline.kind === 'backout'}
          fit={fit}
          zoom={zoom}
        />
      )}
    </Group>
  );
}

type Colors = { accent: string; surface: string };

function Handles({ points, fit, zoom, colors }: { points: Point[]; fit: FitRect; zoom: number; colors: Colors }) {
  return (
    <>
      {points.map((point, i) => {
        const p = planToFitted(point, fit);
        return (
          <Circle
            key={i}
            x={p.x}
            y={p.y}
            radius={screenPx(HANDLE_RADIUS_PX, zoom)}
            fill={colors.surface}
            stroke={colors.accent}
            strokeWidth={screenPx(SELECTION_WIDTH_PX, zoom)}
            perfectDrawEnabled={false}
          />
        );
      })}
    </>
  );
}

function SelectionMark({ item, fit, zoom, colors }: { item: DrawableShape; fit: FitRect; zoom: number; colors: Colors }) {
  const { shape } = item;
  const stroke = { stroke: colors.accent, strokeWidth: screenPx(SELECTION_WIDTH_PX, zoom), perfectDrawEnabled: false };
  switch (shape.type) {
    case 'line':
      return (
        <>
          <Line points={flatPoints(shape.points, fit)} {...stroke} />
          <Handles points={shape.points} fit={fit} zoom={zoom} colors={colors} />
        </>
      );
    case 'lineBezier':
      return (
        <>
          <Line points={bezierPoints(shape, fit)} bezier {...stroke} />
          <Handles points={shape.points.slice(0, 2)} fit={fit} zoom={zoom} colors={colors} />
        </>
      );
    case 'polygon':
      return (
        <>
          <Path data={ringsToPathData(polygonRings(shape, fit))} {...stroke} />
          <Handles points={shape.points} fit={fit} zoom={zoom} colors={colors} />
        </>
      );
    case 'countItem': {
      const [point] = shape.points;
      if (!point) return null;
      const p = planToFitted(point, fit);
      return <Circle x={p.x} y={p.y} radius={screenPx(COUNT_RADIUS_PX + 4, zoom)} {...stroke} />;
    }
    default:
      return null;
  }
}

type PreviewProps = { points: Point[]; pointer: Point | null; color: string; fit: FitRect; zoom: number };

/** The open line: its segments, its points and the rubber band from the last point to the pointer. */
function ChainPreview({ points, pointer, color, fit, zoom }: PreviewProps) {
  const last = points.at(-1);
  const width = screenPx(LINE_WIDTH_PX, zoom);
  return (
    <>
      {points.length > 1 && (
        <Line points={flatPoints(points, fit)} stroke={color} strokeWidth={width} lineCap="round" lineJoin="round" />
      )}
      {last && pointer && (
        <Line
          points={flatPoints([last, pointer], fit)}
          stroke={color}
          strokeWidth={width}
          dash={RUBBER_DASH_PX.map((px) => screenPx(px, zoom))}
          lineCap="round"
        />
      )}
      {points.map((point, i) => {
        const p = planToFitted(point, fit);
        return <Circle key={i} x={p.x} y={p.y} radius={screenPx(LINE_WIDTH_PX, zoom)} fill={color} />;
      })}
    </>
  );
}
