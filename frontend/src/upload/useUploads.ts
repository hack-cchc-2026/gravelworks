import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { createUploadQueue, isActive } from './uploadQueue';

/**
 * Uploads of one project while its screen is open. Every change in the sheets
 * of a file refreshes the sheet list, so rows go from pending to ready alone.
 * Leaving the screen aborts a transfer in flight; files already complete keep
 * processing on the server.
 */
export function useUploads(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const queue = useMemo(
    () =>
      createUploadQueue({
        api,
        projectId,
        onPagesChanged: () => void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) }),
      }),
    [api, projectId, queryClient],
  );
  useEffect(() => queue.connect(), [queue]);
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot);

  return { items, active: isActive(items), add: queue.add, retry: queue.retry, dismiss: queue.dismiss };
}
