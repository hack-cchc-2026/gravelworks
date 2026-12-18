import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';
import type { Page, ScaleRequest, ScaleResponse, TakeoffResponse } from '../../api/types';

/**
 * The scale of a sheet changed. The response carries the page and every
 * measurement of the page, recalculated by the backend: they replace what the
 * cache had. The project totals are asked again.
 */
export function applyScaleResponse(queryClient: QueryClient, response: ScaleResponse): Promise<void> {
  const { page, measurements } = response;
  queryClient.setQueryData<Page>(queryKeys.page(page.id), page);
  queryClient.setQueryData<Page[]>(queryKeys.pages(page.project_id), (list) =>
    list?.map((item) => (item.id === page.id ? page : item)),
  );
  // Only an entry that exists: a takeoff without its shapes would look empty.
  queryClient.setQueryData<TakeoffResponse>(queryKeys.takeoff(page.id), (takeoff) =>
    takeoff ? { ...takeoff, page, measurements } : takeoff,
  );
  return queryClient.invalidateQueries({ queryKey: queryKeys.quantities(page.project_id) });
}

/** Sets the scale of the sheet with a request, or removes it with `null`. */
export function useSaveScale(pageId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ScaleRequest | null) =>
      request ? api.setPageScale(pageId, request) : api.clearPageScale(pageId),
    onSuccess: (response) => applyScaleResponse(queryClient, response),
  });
}
