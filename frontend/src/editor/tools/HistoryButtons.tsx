import { Redo2, Undo2 } from 'lucide-react';
import { useEffect } from 'react';
import type { Page } from '../../api/types';
import { keepFocus } from '../keepFocus';
import { useShapeCommands } from './commands';
import { canRedo, canUndo, openSheet, useTakeoffStore } from './takeoffStore';

/** «Deshacer» and «Rehacer» of the plan toolbar; the same commands as Ctrl+Z and Ctrl+Shift+Z. */
export function HistoryButtons({ page }: { page: Page }) {
  useEffect(() => openSheet(page.id), [page.id]);
  const commands = useShapeCommands(page.id, page.project_id);
  const undoable = useTakeoffStore((state) => canUndo(state, page.id));
  const redoable = useTakeoffStore((state) => canRedo(state, page.id));

  return (
    <>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Deshacer"
        title="Deshacer (Ctrl+Z)"
        disabled={!undoable}
        onMouseDown={keepFocus}
        onClick={() => void commands.undo()}
      >
        <Undo2 aria-hidden="true" />
      </button>
      <button
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Rehacer"
        title="Rehacer (Ctrl+Shift+Z)"
        disabled={!redoable}
        onMouseDown={keepFocus}
        onClick={() => void commands.redo()}
      >
        <Redo2 aria-hidden="true" />
      </button>
    </>
  );
}
