import type { ShapesBatchResponse, TakeoffResponse } from '../../api/types';
import { affectedConditionIds, applyChange, deletedIds, removeShapes, upsertShapes, type Change } from './change';

/** The change drawn at once in the cached takeoff, before the server answers. Quantities wait. */
export function applyOptimistic(takeoff: TakeoffResponse, change: Change): TakeoffResponse {
  return { ...takeoff, shapes: applyChange(takeoff.shapes, change) };
}

/**
 * The answer of `shapes:batch` merged into the cached takeoff: deleted ids out, the written
 * shapes in, and the quantities of the partidas the change touched replaced by the returned
 * ones (the response carries only those). A touched partida missing from the response loses
 * its stale quantities instead of keeping them.
 */
export function mergeBatchResponse(
  takeoff: TakeoffResponse,
  change: Change,
  response: ShapesBatchResponse,
): TakeoffResponse {
  const touched = affectedConditionIds(change);
  for (const measurement of response.measurements) touched.add(measurement.condition_id);
  return {
    ...takeoff,
    shapes: upsertShapes(removeShapes(takeoff.shapes, deletedIds(change)), response.shapes),
    measurements: [
      ...takeoff.measurements.filter((measurement) => !touched.has(measurement.condition_id)),
      ...response.measurements,
    ],
  };
}
