import { useQueryClient } from '@tanstack/react-query';
import { DraftingCompass } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { useApi } from '../api/context';
import { errorMessage } from '../api/errors';
import { queryKeys } from '../api/queries';
import type { Page } from '../api/types';
import { buildDxf, downloadDxf, dxfProblem, dxfProblemMessage } from './dxf';
import { sheetFileName } from './filenames';

export type DxfMenuItemProps = {
  projectId: string;
  pageId: string;
  /** The sheet; while it loads the option waits, disabled. */
  page: Page | undefined;
  projectName: string | undefined;
  /** Called once the download has started. */
  onDone: () => void;
};

const DESCRIPTION = 'Las mediciones de esta hoja en metros, una capa por partida (DXF)';

/**
 * "DXF para AutoCAD": built in the browser from the shapes and partidas already in the cache.
 * Without scale it stays in the menu, disabled (`aria-disabled`, so the arrows still reach it)
 * and its title says why.
 */
export function DxfMenuItem({ projectId, pageId, page, projectName, onDone }: DxfMenuItemProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const problem = page ? dxfProblem(page) : null;
  const disabled = !page || problem !== null || busy;
  const title = problem ? dxfProblemMessage(problem) : DESCRIPTION;

  async function onClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (disabled || !page) return;
    setBusy(true);
    setFailure(null);
    try {
      const [takeoff, conditions] = await Promise.all([
        queryClient.ensureQueryData({ queryKey: queryKeys.takeoff(pageId), queryFn: () => api.getTakeoff(pageId) }),
        queryClient.ensureQueryData({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId) }),
      ]);
      downloadDxf(buildDxf({ page, shapes: takeoff.shapes, conditions }), sheetFileName(projectName, page.name, 'dxf'));
      setBusy(false);
      onDone();
    } catch (error) {
      console.error(error);
      setBusy(false);
      setFailure(errorMessage(error));
    }
  }

  return (
    <>
      <button
        type="button"
        role="menuitem"
        className="gw-export__item"
        title={title}
        aria-disabled={disabled || undefined}
        aria-busy={busy || undefined}
        onClick={onClick}
      >
        <DraftingCompass aria-hidden="true" />
        DXF para AutoCAD
      </button>
      {failure && (
        <p className="gw-export__error" role="alert">
          {failure}
        </p>
      )}
    </>
  );
}
