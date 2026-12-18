import { useState } from 'react';
import { Circle, Group, Line } from 'react-konva';
import type { Point } from '../../api/types';
import { isInsidePlan, planToFitted } from '../coords';
import { useToolStore } from '../toolStore';
import { usePlanPointer, usePlanView } from '../viewContext';
import { useScaleStore } from './store';

/** Screen pixels: they do not grow with the zoom. */
const STROKE = 2;
const HANDLE_RADIUS = 5;
const DASH = [8, 6];

/** Konva cannot read CSS variables: the token is resolved once from the document. */
function tokenColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/**
 * The calibration line over the sheet, and the capture of its two clicks while
 * the «Calibrar» tab is open. A child of <PlanViewer>: fitted-plan pixels.
 */
export function CalibrationLayer() {
  const { fit, zoom } = usePlanView();
  const active = useScaleStore((state) => state.open && state.tab === 'calibrate');
  const points = useScaleStore((state) => state.points);
  const capturing = useToolStore((state) => state.tool === 'calibrate') && active;
  const [hover, setHover] = useState<Point | null>(null);
  const [colors] = useState(() => ({
    line: tokenColor('--color-focus', '#2f6fe0'),
    fill: tokenColor('--color-surface', '#ffffff'),
  }));

  usePlanPointer(
    {
      onClick: (point) => useScaleStore.getState().placePoint(point),
      onMove: (point) => setHover(isInsidePlan(point) ? point : null),
    },
    capturing,
  );

  if (!active || points.length === 0) return null;

  // With one point, the line follows the pointer until the second click.
  const ends = points.length === 1 && capturing && hover ? [points[0], hover] : points;
  const xy = ends.map((point) => planToFitted(point, fit));

  return (
    <Group listening={false}>
      {xy.length === 2 && (
        <Line
          points={[xy[0].x, xy[0].y, xy[1].x, xy[1].y]}
          stroke={colors.line}
          strokeWidth={STROKE}
          strokeScaleEnabled={false}
          // Konva strokes an unscaled line without the transform: the dash is in screen pixels already.
          dash={DASH}
        />
      )}
      {points.map((point, index) => {
        const at = planToFitted(point, fit);
        return (
          <Circle
            key={index}
            x={at.x}
            y={at.y}
            radius={HANDLE_RADIUS / zoom}
            fill={colors.fill}
            stroke={colors.line}
            strokeWidth={STROKE}
            strokeScaleEnabled={false}
          />
        );
      })}
    </Group>
  );
}
