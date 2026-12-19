import { memo, useMemo, useState } from 'react';
import { Circle, Group, Line, Path, Rect, Text } from 'react-konva';
import type { Page } from '../../api/types';
import { useConditions } from '../../conditions/queries';
import { useActiveConditionId } from '../../conditions/store';
import { planToFitted } from '../coords';
import type { FitRect } from '../fit';
import { tokenColor } from '../tokenColor';
import { usePlanPointer, usePlanView } from '../viewContext';
import {
  ACTIVE_LINE_WIDTH_PX,
  AREA_FILL_OPACITY,
  bezierPoints,
  COUNT_HIT_RADIUS_PX,
  COUNT_OUTLINE_PX,
  countRadiusPx,
  drawableShapes,
  flatPoints,
  LINE_OPACITY,
  LINE_WIDTH_PX,
  nearestCountId,
  polygonRings,
  ringsToPathData,
  screenPx,
  withAlpha,
  type DrawableShape,
} from './geometry';
import { LABEL_FONT_PX, labelSize, measureLabelsFor, type MeasureLabel } from './measureLabels';
import { useRoomsUi } from '../recintos/uiStore';
import { useRooms } from '../recintos/useRooms';
import { usePageShapes } from './queries';
import { useTakeoffStore } from './takeoffStore';

const LABEL_BACKGROUND = 'rgba(255, 255, 255, 0.85)';
const LABEL_TEXT = '#111827';
const LABEL_FONT = 'Arial, Helvetica, sans-serif';

/**
 * Every shape of the sheet, drawn with the colour of its partida over the plan image.
 * Rendered as a child of the viewer's canvas (see viewContext.ts): zoom and scroll come
 * from the viewer; strokes, marks and labels keep their size on screen. Not interactive: the
 * tools hit-test in plan coordinates instead of listening to Konva nodes, and the layer
 * follows the pointer itself to enlarge the count mark under it.
 */
export function ShapesLayer({ page }: { page: Page }) {
  const { fit, zoom } = usePlanView();
  const shapes = usePageShapes(page.id);
  const conditions = useConditions(page.project_id);
  const activeId = useActiveConditionId();
  const selection = useTakeoffStore((state) => state.selection);
  // With the room labels on and rooms to label, each room writes its own area, so the plain area label steps aside.
  const labelsOn = useRoomsUi((state) => state.labelsOn);
  const { rooms } = useRooms(page);
  const roomLabels = labelsOn && rooms.length > 0;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // Outline of the count marks: the only colour of the layer that is not a partida colour.
  const outline = useMemo(() => tokenColor('--color-surface', '#ffffff'), []);

  const drawable = useMemo(
    () => drawableShapes(shapes.data ?? [], conditions.data ?? []),
    [shapes.data, conditions.data],
  );
  const selected = useMemo(() => new Set(selection), [selection]);

  usePlanPointer({ onMove: (point) => setHoveredId(nearestCountId(drawable, point, fit, zoom, COUNT_HIT_RADIUS_PX)) });

  const emphasized = (item: DrawableShape) => item.shape.condition_id === activeId || selected.has(item.shape.id);

  return (
    <Group listening={false}>
      {drawable.map((item) => (
        <ShapeNode
          key={item.shape.id}
          item={item}
          fit={fit}
          zoom={zoom}
          emphasis={emphasized(item) || item.shape.id === hoveredId}
          outline={outline}
        />
      ))}
      {drawable.map((item) => (
        <ShapeLabels
          key={item.shape.id}
          item={item}
          page={page}
          fit={fit}
          zoom={zoom}
          detailed={emphasized(item)}
          skip={roomLabels && item.shape.type === 'polygon'}
        />
      ))}
    </Group>
  );
}

type NodeProps = { item: DrawableShape; fit: FitRect; zoom: number; emphasis: boolean; outline: string };

const ShapeNode = memo(function ShapeNode({ item, fit, zoom, emphasis, outline }: NodeProps) {
  const { shape, color } = item;
  const strokeWidth = screenPx(emphasis ? ACTIVE_LINE_WIDTH_PX : LINE_WIDTH_PX, zoom);

  switch (shape.type) {
    case 'line':
      return (
        <Line
          points={flatPoints(shape.points, fit)}
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={LINE_OPACITY}
          lineCap="round"
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      );
    case 'lineBezier':
      return (
        <Line
          points={bezierPoints(shape, fit)}
          bezier
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={LINE_OPACITY}
          lineCap="round"
          perfectDrawEnabled={false}
        />
      );
    case 'polygon':
      return (
        <Path
          data={ringsToPathData(polygonRings(shape, fit))}
          fill={withAlpha(color, AREA_FILL_OPACITY)}
          fillRule="evenodd"
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={LINE_OPACITY}
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      );
    case 'countItem': {
      const [point] = shape.points;
      if (!point) return null;
      const center = planToFitted(point, fit);
      return (
        <Circle
          x={center.x}
          y={center.y}
          radius={screenPx(countRadiusPx(emphasis), zoom)}
          fill={color}
          stroke={outline}
          strokeWidth={screenPx(COUNT_OUTLINE_PX, zoom)}
          perfectDrawEnabled={false}
        />
      );
    }
    default:
      return null;
  }
});

type LabelsProps = { item: DrawableShape; page: Page; fit: FitRect; zoom: number; detailed: boolean; skip: boolean };

/** The measure of a line or an area, in a small label of fixed size on screen. Counts have none. */
const ShapeLabels = memo(function ShapeLabels({ item, page, fit, zoom, detailed }: LabelsProps) {
  const labels = useMemo(
    () => measureLabelsFor(item.shape, page, fit, zoom, detailed),
    [item.shape, page, fit, zoom, detailed],
  );
  return (
    <>
      {labels.map((label) => (
        <LabelNode key={label.key} label={label} zoom={zoom} />
      ))}
    </>
  );
});

function LabelNode({ label, zoom }: { label: MeasureLabel; zoom: number }) {
  const { width, height } = labelSize(label.text);
  const scale = screenPx(1, zoom);
  return (
    <Group x={label.x} y={label.y} scaleX={scale} scaleY={scale} listening={false}>
      <Rect x={-width / 2} y={-height / 2} width={width} height={height} fill={LABEL_BACKGROUND} cornerRadius={3} />
      <Text
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        text={label.text}
        align="center"
        verticalAlign="middle"
        fontSize={LABEL_FONT_PX}
        fontFamily={LABEL_FONT}
        fill={LABEL_TEXT}
      />
    </Group>
  );
}
