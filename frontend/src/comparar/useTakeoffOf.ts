import { useQuery } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';

/** Takeoff of one sheet, in the cache entry the editor and the itemizado share. Always asks again when the screen opens. */
export function useTakeoffOf(pageId: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.takeoff(pageId ?? ''),
    queryFn: () => api.getTakeoff(pageId ?? ''),
    enabled: pageId !== undefined,
    refetchOnMount: 'always',
  });
}
