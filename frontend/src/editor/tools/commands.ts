import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { ApiClient } from '../../api/client';
import { useApi } from '../../api/context';
import { ApiError, errorMessage } from '../../api/errors';
import { queryKeys } from '../../api/queries';
import type { TakeoffResponse } from '../../api/types';
import { invertChange, isEmptyChange, toBatchRequest, type Change } from './change';
import { applyOptimistic, mergeBatchResponse } from './takeoffCache';
import {
  beginBatch,
  endBatch,
  finishRedoStep,
  finishUndoStep,
  notify,
  recordGesture,
  returnRedoStep,
  returnUndoStep,
  takeRedoStep,
  takeUndoStep,
  isDrawing,
  undoChainPoint,
  useTakeoffStore,
} from './takeoffStore';

/** The server was not reached or failed by itself (`network_error`, 5xx): worth trying again. */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.code === 'network_error' || error.status === 0 || error.status >= 500;
}

type Deps = { api: ApiClient; queryClient: QueryClient; pageId: string; projectId: string };

export type ShapeCommands = {
  /** A finished gesture: drawn at once, one `shapes:batch` call, one step of undo once saved. */
  commit: (change: Change) => Promise<void>;
  /** The last point of the open line or outline, or else the last saved gesture. */
  undo: () => Promise<void>;
  redo: () => Promise<void>;
};

/** Calls go one after the other, so a quick undo never overtakes the gesture it undoes. */
let queue: Promise<void> = Promise.resolve();

/** Resolves once every call sent so far has been answered (for tests). */
export function shapeCallsSettled(): Promise<void> {
  return queue;
}

/**
 * Every write of the measuring tools goes through here. The change is drawn in the cached
 * takeoff right away; the answer replaces the shapes and the quantities of the partidas it
 * touched, and the project totals are asked again. On error the change is reverted and the
 * message is chosen by the error code (never the server text).
 */
export function createShapeCommands({ api, queryClient, pageId, projectId }: Deps): ShapeCommands {
  const key = queryKeys.takeoff(pageId);
  const update = (fn: (takeoff: TakeoffResponse) => TakeoffResponse) =>
    queryClient.setQueryData<TakeoffResponse>(key, (takeoff) => (takeoff ? fn(takeoff) : takeoff));

  function send(change: Change, onSaved: () => void, onFailed: (error: unknown) => void = () => {}): Promise<void> {
    update((takeoff) => applyOptimistic(takeoff, change));
    beginBatch();
    const run = async () => {
      try {
        const response = await api.shapesBatch(pageId, toBatchRequest(change));
        update((takeoff) => mergeBatchResponse(takeoff, change, response));
        onSaved();
        void queryClient.invalidateQueries({ queryKey: queryKeys.quantities(projectId) });
      } catch (error) {
        update((takeoff) => applyOptimistic(takeoff, invertChange(change)));
        // The inverse may not be the whole truth (another writer, a partial state): ask again.
        void queryClient.invalidateQueries({ queryKey: key });
        notify(errorMessage(error), 'error');
        onFailed(error);
      } finally {
        endBatch();
      }
    };
    queue = queue.then(run, run);
    return queue;
  }

  return {
    commit: (change) => {
      if (isEmptyChange(change)) return Promise.resolve();
      return send(change, () => recordGesture(pageId, change));
    },
    undo: () => {
      if (undoChainPoint()) return Promise.resolve();
      if (useTakeoffStore.getState().pending > 0) return Promise.resolve();
      const step = takeUndoStep(pageId);
      if (!step) return Promise.resolve();
      return send(
        invertChange(step),
        () => finishUndoStep(pageId, step),
        (error) => {
          // Not reached: try again later. Refused (say, its partida was deleted): dropped.
          if (isTransient(error)) returnUndoStep(pageId, step);
        },
      );
    },
    redo: () => {
      const state = useTakeoffStore.getState();
      if (state.pending > 0 || isDrawing(state)) return Promise.resolve();
      const step = takeRedoStep(pageId);
      if (!step) return Promise.resolve();
      return send(
        step,
        () => finishRedoStep(pageId, step),
        (error) => {
          if (isTransient(error)) returnRedoStep(pageId, step);
        },
      );
    },
  };
}

export function useShapeCommands(pageId: string, projectId: string): ShapeCommands {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMemo(
    () => createShapeCommands({ api, queryClient, pageId, projectId }),
    [api, queryClient, pageId, projectId],
  );
}
