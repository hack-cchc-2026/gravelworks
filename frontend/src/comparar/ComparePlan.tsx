import { memo, useMemo, useRef } from 'react';
import { Circle, Group, Line, Path } from 'react-konva';
import { useApi } from '../api/context';
import type { Condition, Page, Shape } from '../api/types';
import { planToFitted } from '../editor/coords';
import type { FitRect } from '../editor/fit';
import { PlanCanvas } from '../editor/PlanCanvas';
import type { NormRect } from '../editor/contentBox';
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
import type { ShapeChange, SheetChanges } from './changes';

/** What stays of a shape when something else is the one picked: still there, but quiet. */
const DIMMED_OPACITY = 0.2;
const COUNT_OUTLINE = '#ffffff';
/** A count mark is this share of the width of the sheet on screen, so small viewers get small marks. */
const COUNT_RADIUS_SHARE = 0.006;
const COUNT_MIN_RADIUS_PX = 3;
/** The halo behind what changed: the colour of the «Cambió» badge, see-through so the plan reads under it. */
const HALO_TOKEN = '--color-on-info-soft';
const HALO_FALLBACK = '#1a5aa8';
const HALO_OPACITY = 0.45;
const HALO_WIDTH_PX = 12;
const HALO_COUNT_PX = 5;

type Props = {
  page: Page;
  shapes: readonly Shape[];
  conditions: readonly Condition[];
  /** The partida picked in the table: what changed of it is drawn strong, the rest dimmed. `null` shows all the same. */
  highlightId: string | null;
  /** The shapes of this sheet that are not on the other one: they get a halo. */
  changes: SheetChanges;
  /** Partidas with a change on either sheet. A picked partida with none is highlighted whole. */
  changedIds: ReadonlySet<string>;
  /** What the first view frames; undefined while the measurements of both sheets load. */
  contentBox: NormRect | null | undefined;
};

/**
 * One sheet in read-only mode: the plan with its measurements drawn over it, zoom and pan, and no tools.
 * Another sheet is another viewer, so zoom and scroll start over.
 */
export function ComparePlan(props: Props) {
  return <ComparePlanFrame key={props.page.id} {...props} />;
}

function ComparePlanFrame({ page, contentBox, ...drawing }: Props) {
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
          contentBox={contentBox}
        >
          <CompareShapes {...drawing} />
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

type DrawingProps = Pick<Props, 'shapes' | 'conditions' | 'highlightId' | 'changes' | 'changedIds'>;

function haloColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue(HALO_TOKEN).trim() || HALO_FALLBACK;
}

function CompareShapes({ shapes, conditions, highlightId, changes, changedIds }: DrawingProps) {
  const { fit, zoom } = usePlanView();
  const drawable = useMemo(() => drawableShapes([...shapes], [...conditions]), [shapes, conditions]);
  const color = useMemo(() => haloColor(), []);
  const radius = Math.min(COUNT_RADIUS_PX, Math.max(COUNT_MIN_RADIUS_PX, fit.width * zoom * COUNT_RADIUS_SHARE));

  const modeOf = ({ shape }: DrawableShape): Mode => {
    if (highlightId === null) return 'plain';
    if (shape.condition_id !== highlightId) return 'dimmed';
    return !changedIds.has(highlightId) || changes.has(shape.id) ? 'strong' : 'dimmed';
  };

  return (
    <Group listening={false}>
      {/* All the halos under all the shapes, so a halo never covers a mark. */}
      {drawable.map((item) => {
        const change = changes.get(item.shape.id);
        if (change === undefined || modeOf(item) === 'dimmed') return null;
        return <HaloNode key={item.shape.id} item={item} change={change} color={color} radius={radius} fit={fit} zoom={zoom} />;
      })}
      {drawable.map((item) => (
        <ShapeNode key={item.shape.id} item={item} fit={fit} zoom={zoom} radius={radius} mode={modeOf(item)} />
      ))}
    </Group>
  );
}

type HaloProps = { item: DrawableShape; change: ShapeChange; color: string; radius: number; fit: FitRect; zoom: number };

const HaloNode = memo(function HaloNode({ item, change, color, radius, fit, zoom }: HaloProps) {
  const { shape } = item;
  const stroke = { stroke: color, strokeWidth: screenPx(HALO_WIDTH_PX, zoom), opacity: HALO_OPACITY, lineCap: 'round', lineJoin: 'round', perfectDrawEnabled: false } as const;
  switch (shape.type) {
    case 'line':
      return <Line points={flatPoints(shape.points, fit)} {...stroke} />;
    case 'lineBezier':
      return <Line points={bezierPoints(shape, fit)} bezier {...stroke} />;
    case 'polygon': {
      // Only the holes that differ, unless the outline itself is new.
      const holes = change === 'whole' ? null : change.map((index) => shape.meta.backouts?.[index] ?? []);
      const rings = holes ? holes.map((ring) => ring.map((point) => planToFitted(point, fit))) : polygonRings(shape, fit);
      return <Path data={ringsToPathData(rings.filter((ring) => ring.length >= 3))} {...stroke} />;
    }
    case 'countItem': {
      const [point] = shape.points;
      if (!point) return null;
      const center = planToFitted(point, fit);
      return <Circle x={center.x} y={center.y} radius={screenPx(radius + HALO_COUNT_PX, zoom)} fill={color} opacity={HALO_OPACITY} perfectDrawEnabled={false} />;
    }
    default:
      return null;
  }
});

type Mode = 'plain' | 'strong' | 'dimmed';
type NodeProps = { item: DrawableShape; fit: FitRect; zoom: number; radius: number; mode: Mode };

const ShapeNode = memo(function ShapeNode({ item, fit, zoom, radius, mode }: NodeProps) {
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
          radius={screenPx(radius + (strong ? 3 : 0), zoom)}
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
