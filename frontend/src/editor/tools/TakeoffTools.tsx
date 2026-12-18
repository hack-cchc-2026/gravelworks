import type { Group as KonvaGroup } from 'konva/lib/Group';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Circle, Group, Line, Path } from 'react-konva';
import type { Page, Point, Shape } from '../../api/types';
import { useActiveCondition, useConditions } from '../../conditions/queries';
import { planToFitted } from '../coords';
import type { FitRect } from '../fit';
import { useToolStore } from '../toolStore';
import { usePlanPointer, usePlanView } from '../viewContext';
import { isDrawingTool, useToolDisarming } from './arming';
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
import { clickOnPlan, finishChain, keyOnPlan, type ToolContext } from './interaction';
import { keysBelongElsewhere, shortcutOf } from './keys';
import { usePageShapes } from './queries';
import { openSheet, setChain, setSelection, useTakeoffStore } from './takeoffStore';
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
  const { fit, zoom } = usePlanView();
  useToolDisarming();
  const tool = useToolStore((state) => state.tool);
  const condition = useActiveCondition(page.project_id);
  const shapes = usePageShapes(page.id).data ?? NO_SHAPES;
  const conditions = useConditions(page.project_id).data;
  const drawables = useMemo(() => drawableShapes(shapes, conditions ?? []), [shapes, conditions]);
  const commands = useShapeCommands(page.id, page.project_id);
  const chain = useTakeoffStore((state) => state.chain);
  const selection = useTakeoffStore((state) => state.selection);
  const [pointer, setPointer] = useState<Point | null>(null);
  const groupRef = useRef<KonvaGroup | null>(null);

  const ctx: ToolContext = { tool, pageId: page.id, condition, shapes, drawables, fit, zoom, commands };
  const latest = useRef(ctx);
  useLayoutEffect(() => {
    latest.current = ctx;
  });

  // This sheet's history; a line left open when the sheet closes is dropped, not saved.
  useLayoutEffect(() => {
    openSheet(page.id);
    return () => setChain(null);
  }, [page.id]);

  // Leaving the line tool (Esc, another tool) or changing partida finishes the open line.
  const activeId = condition?.id ?? null;
  useEffect(() => {
    const open = useTakeoffStore.getState().chain;
    if (open && (tool !== 'line' || open.conditionId !== activeId)) finishChain(latest.current);
  }, [tool, activeId]);

  // Another tool starts with nothing selected.
  useEffect(() => setSelection([]), [tool]);

  // Shapes that are gone (undo, the assistant, another tab) leave the selection.
  useEffect(() => {
    const current = useTakeoffStore.getState().selection;
    if (current.length === 0) return;
    const ids = new Set(shapes.map((shape) => shape.id));
    if (current.some((id) => !ids.has(id))) setSelection(current.filter((id) => ids.has(id)));
  }, [shapes]);

  usePlanPointer({
    onClick: (point, event) => {
      clickOnPlan(latest.current, point, { shift: event.shiftKey, clicks: event.detail });
      // The rubber band of a new line starts at the click, not where the last line ended.
      setPointer(point);
    },
    onMove: (point) => {
      if (useTakeoffStore.getState().chain) setPointer(point);
    },
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (keysBelongElsewhere(event.target)) return;
      const shortcut = shortcutOf(event);
      if (!shortcut) return;
      if (event.repeat && (shortcut === 'delete' || shortcut === 'backspace')) return;
      if (keyOnPlan(latest.current, shortcut)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Crosshair while a drawing tool is armed (the viewer keeps its own cursor while panning).
  useEffect(() => {
    const container = groupRef.current?.getStage()?.container();
    container?.classList.toggle('gw-takeoff--drawing', isDrawingTool(tool));
  }, [tool]);

  const colors = useMemo(
    () => ({ accent: tokenColor('--color-accent', '#f5a524'), surface: tokenColor('--color-surface', '#ffffff') }),
    [],
  );
  const selected = useMemo(() => {
    const ids = new Set(selection);
    return drawables.filter((item) => ids.has(item.shape.id));
  }, [drawables, selection]);

  return (
    <Group ref={groupRef} listening={false}>
      {selected.map((item) => (
        <SelectionMark key={item.shape.id} item={item} fit={fit} zoom={zoom} colors={colors} />
      ))}
      {chain && condition && chain.conditionId === condition.id && (
        <ChainPreview points={chain.points} pointer={pointer} color={condition.color} fit={fit} zoom={zoom} />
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
