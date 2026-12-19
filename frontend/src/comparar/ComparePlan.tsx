import { memo, useMemo, useRef } from 'react';
import { Circle, Group, Line, Path } from 'react-konva';
import { useApi } from '../api/context';
import type { Condition, Page, Shape } from '../api/types';
import { planToFitted } from '../editor/coords';
import type { FitRect } from '../editor/fit';
import { PlanCanvas } from '../editor/PlanCanvas';
import { planSize } from '../editor/planSize';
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
} from '../editor/tools/geometry';
import { useImage } from '../editor/useImage';
import { usePlanView } from '../editor/viewContext';

/** What stays of a shape when another partida is the one picked: still there, but quiet. */
const DIMMED_OPACITY = 0.2;
const COUNT_OUTLINE = '#ffffff';

type Props = {
  page: Page;
  shapes: readonly Shape[];
  conditions: readonly Condition[];
  /** The partida picked in the table: its shapes are drawn strong, the others dimmed. `null` shows all the same. */
  highlightId: string | null;
};

/**
 * One sheet in read-only mode: the plan with its measurements drawn over it, zoom and pan, and no tools.
 * Another sheet is another viewer, so zoom and scroll start over.
 */
export function ComparePlan({ page, shapes, conditions, highlightId }: Props) {
  return <ComparePlanFrame key={page.id} page={page} shapes={shapes} conditions={conditions} highlightId={highlightId} />;
}

function ComparePlanFrame({ page, shapes, conditions, highlightId }: Props) {
  const api = useApi();
  const { state, retry } = useImage(api.pageImageUrl(page));
  const frameRef = useRef<HTMLDivElement>(null);
  const size = state.status === 'ready' ? planSize(page, state.image) : null;
  const status = state.status === 'ready' && !size ? 'empty' : state.status;

  return (
    <div className="gw-viewer" ref={frameRef}>
      {state.status === 'ready' && size && (
        <PlanCanvas
          image={state.image}
          imageWidth={size.width}
          imageHeight={size.height}
          label={`Plano ${page.name}`}
          wheelArea={frameRef}
        >
          <CompareShapes shapes={shapes} conditions={conditions} highlightId={highlightId} />
        </PlanCanvas>
      )}
      {status === 'loading' && (
        <div className="gw-viewer__message">
          <p className="gw-muted" role="status">
            Cargando el plano
          </p>
        </div>
      )}
      {(status === 'error' || status === 'empty') && (
        <div className="gw-viewer__message">
          <div className="gw-alert" role="alert">
            {status === 'empty' ? 'La imagen del plano llegó sin tamaño y no se puede mostrar.' : 'No se pudo cargar la imagen del plano.'}
            <button type="button" className="gw-btn" onClick={retry}>
              Reintentar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CompareShapes({ shapes, conditions, highlightId }: Pick<Props, 'shapes' | 'conditions' | 'highlightId'>) {
  const { fit, zoom } = usePlanView();
  const drawable = useMemo(() => drawableShapes([...shapes], [...conditions]), [shapes, conditions]);
  return (
    <Group listening={false}>
      {drawable.map((item) => (
        <ShapeNode
          key={item.shape.id}
          item={item}
          fit={fit}
          zoom={zoom}
          mode={highlightId === null ? 'plain' : item.shape.condition_id === highlightId ? 'strong' : 'dimmed'}
        />
      ))}
    </Group>
  );
}

type NodeProps = { item: DrawableShape; fit: FitRect; zoom: number; mode: 'plain' | 'strong' | 'dimmed' };

const ShapeNode = memo(function ShapeNode({ item, fit, zoom, mode }: NodeProps) {
  const { shape, color } = item;
  const strong = mode === 'strong';
  const opacity = mode === 'dimmed' ? DIMMED_OPACITY : 1;
  const strokeWidth = screenPx(strong ? ACTIVE_LINE_WIDTH_PX + 1 : LINE_WIDTH_PX, zoom);

  switch (shape.type) {
    case 'line':
      return <Line points={flatPoints(shape.points, fit)} stroke={color} strokeWidth={strokeWidth} opacity={opacity} lineCap="round" lineJoin="round" perfectDrawEnabled={false} />;
    case 'lineBezier':
      return <Line points={bezierPoints(shape, fit)} bezier stroke={color} strokeWidth={strokeWidth} opacity={opacity} lineCap="round" perfectDrawEnabled={false} />;
    case 'polygon':
      return (
        <Path
          data={ringsToPathData(polygonRings(shape, fit))}
          fill={withAlpha(color, strong ? AREA_FILL_OPACITY * 1.5 : AREA_FILL_OPACITY)}
          fillRule="evenodd"
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={opacity}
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
          radius={screenPx(COUNT_RADIUS_PX + (strong ? 3 : 0), zoom)}
          fill={color}
          stroke={COUNT_OUTLINE}
          strokeWidth={screenPx(COUNT_OUTLINE_PX, zoom)}
          opacity={opacity}
          perfectDrawEnabled={false}
        />
      );
    }
    default:
      return null;
  }
});
