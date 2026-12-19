import { memo, useMemo } from 'react';
import { Circle, Group, Line, Path } from 'react-konva';
import type { Page } from '../../api/types';
import { useConditions } from '../../conditions/queries';
import { useActiveConditionId } from '../../conditions/store';
import { planToFitted } from '../coords';
import type { FitRect } from '../fit';
import { tokenColor } from '../tokenColor';
import { usePlanView } from '../viewContext';
import {
  ACTIVE_LINE_WIDTH_PX,
  AREA_FILL_OPACITY,
  bezierPoints,
  COUNT_OUTLINE_PX,
  COUNT_RADIUS_PX,
  drawableShapes,
  flatPoints,
  LINE_WIDTH_PX,
  polygonRings,
  ringsToPathData,
  screenPx,
  withAlpha,
  type DrawableShape,
} from './geometry';
import { usePageShapes } from './queries';

/**
 * Every shape of the sheet, drawn with the colour of its partida over the plan image.
 * Rendered as a child of the viewer's canvas (see viewContext.ts): zoom and scroll come
 * from the viewer; strokes and marks keep their size on screen. Not interactive: the
 * tools hit-test in plan coordinates instead of listening to Konva nodes.
 */
export function ShapesLayer({ page }: { page: Page }) {
  const { fit, zoom } = usePlanView();
  const shapes = usePageShapes(page.id);
  const conditions = useConditions(page.project_id);
  const activeId = useActiveConditionId();
  // Outline of the count marks: the only colour of the layer that is not a partida colour.
  const outline = useMemo(() => tokenColor('--color-surface', '#ffffff'), []);

  const drawable = useMemo(
    () => drawableShapes(shapes.data ?? [], conditions.data ?? []),
    [shapes.data, conditions.data],
  );

  return (
    <Group listening={false}>
      {drawable.map((item) => (
        <ShapeNode
          key={item.shape.id}
          item={item}
          fit={fit}
          zoom={zoom}
          active={item.shape.condition_id === activeId}
          outline={outline}
        />
      ))}
    </Group>
  );
}

type NodeProps = { item: DrawableShape; fit: FitRect; zoom: number; active: boolean; outline: string };

const ShapeNode = memo(function ShapeNode({ item, fit, zoom, active, outline }: NodeProps) {
  const { shape, color } = item;
  const strokeWidth = screenPx(active ? ACTIVE_LINE_WIDTH_PX : LINE_WIDTH_PX, zoom);

  switch (shape.type) {
    case 'line':
      return (
        <Line
          points={flatPoints(shape.points, fit)}
          stroke={color}
          strokeWidth={strokeWidth}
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
          radius={screenPx(COUNT_RADIUS_PX + (active ? 1 : 0), zoom)}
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
