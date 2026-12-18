import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';
import type { Shape, TakeoffResponse } from '../../api/types';

const shapesOf = (takeoff: TakeoffResponse): Shape[] => takeoff.shapes;

/**
 * Shapes of the open sheet. Same cache entry as the quantities of the conditions panel
 * (`queryKeys.takeoff`), so whatever writes it (tools, assistant) is drawn at once.
 */
export function usePageShapes(pageId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.takeoff(pageId),
    queryFn: () => api.getTakeoff(pageId),
    select: shapesOf,
  });
}
