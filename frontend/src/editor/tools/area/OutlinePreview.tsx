import { Circle, Line } from 'react-konva';
import type { Point } from '../../../api/types';
import { planToFitted } from '../../coords';
import type { FitRect } from '../../fit';
import { flatPoints, LINE_WIDTH_PX, screenPx, withAlpha } from '../geometry';
import { closesOutline } from './outline';

/** Fill of an area while it is drawn (the saved area is filled at 0.5). */
const DRAFT_FILL_OPACITY = 0.2;
const RUBBER_DASH_PX = [6, 4];
/** The first point grows when a click there would close the outline, in screen pixels. */
const CLOSE_MARK_RADIUS_PX = 7;

type Props = {
  points: Point[];
  pointer: Point | null;
  color: string;
  /** A hole: drawn as a dashed outline without fill. */
  hole: boolean;
  fit: FitRect;
  zoom: number;
};

/**
 * The outline being drawn: its edges, the rubber band from the last point to the pointer,
 * the dashed edge that would close it, and its points. The first point grows when the
 * pointer is close enough to close the outline with a click.
 */
export function OutlinePreview({ points, pointer, color, hole, fit, zoom }: Props) {
  const width = screenPx(LINE_WIDTH_PX, zoom);
  const dash = RUBBER_DASH_PX.map((px) => screenPx(px, zoom));
  const first = points[0];
  const last = points.at(-1);
  const closing = pointer !== null && closesOutline(points, pointer, fit, zoom);
  const ring = pointer && !closing ? [...points, pointer] : points;

  return (
    <>
      {!hole && ring.length >= 3 && (
        <Line points={flatPoints(ring, fit)} closed fill={withAlpha(color, DRAFT_FILL_OPACITY)} perfectDrawEnabled={false} />
      )}
      {points.length > 1 && (
        <Line
          points={flatPoints(points, fit)}
          stroke={color}
          strokeWidth={width}
          dash={hole ? dash : undefined}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {last && pointer && !closing && (
        <Line points={flatPoints([last, pointer], fit)} stroke={color} strokeWidth={width} dash={dash} lineCap="round" />
      )}
      {first && pointer && points.length > 1 && !closing && (
        <Line points={flatPoints([pointer, first], fit)} stroke={color} strokeWidth={screenPx(1, zoom)} dash={dash} />
      )}
      {closing && last && first && (
        <Line points={flatPoints([last, first], fit)} stroke={color} strokeWidth={width} dash={dash} lineCap="round" />
      )}
      {points.map((point, i) => {
        const p = planToFitted(point, fit);
        const big = i === 0 && closing;
        return (
          <Circle
            key={i}
            x={p.x}
            y={p.y}
            radius={screenPx(big ? CLOSE_MARK_RADIUS_PX : LINE_WIDTH_PX, zoom)}
            fill={color}
          />
        );
      })}
    </>
  );
}
