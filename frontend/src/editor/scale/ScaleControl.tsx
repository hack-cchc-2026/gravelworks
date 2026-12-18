import { DraftingCompass, Ruler } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { Page } from '../../api/types';
import { keepFocus } from '../keepFocus';
import { scaleLabel } from './presets';
import { ScalePopover } from './ScalePopover';
import { useScaleStore } from './store';
import './scale.css';

const NOTE_MS = 2500;

/**
 * Scale of the sheet in the plan toolbar: a warning chip «Fija la escala» when
 * the sheet has none, the scale label when it has one. It opens the popover
 * below the toolbar.
 *
 * The chip itself uses neither the plan view nor the query client: the toolbar
 * is also rendered while the image loads, outside the view context.
 */
export function ScaleControl({ page }: { page: Page }) {
  const open = useScaleStore((state) => state.open);
  const popoverId = useId();
  const [note, setNote] = useState<string | null>(null);
  const label = scaleLabel(page.scale);

  // Another sheet or leaving the editor: nothing stays open or armed.
  useEffect(() => () => useScaleStore.getState().close(), []);

  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  function toggle() {
    const store = useScaleStore.getState();
    if (store.open) store.close();
    else {
      setNote(null);
      store.openPopover();
    }
  }

  return (
    <>
      <button
        type="button"
        className="gw-viewer__tool gw-scale__chip"
        data-state={open ? 'open' : label ? 'set' : 'missing'}
        aria-label={label ? `Escala: ${label}` : 'Fija la escala'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        title={label ? 'Cambiar la escala de la hoja' : 'La hoja no tiene escala: las longitudes y áreas no se miden'}
        onMouseDown={keepFocus}
        onClick={toggle}
      >
        {label ? <Ruler aria-hidden="true" /> : <DraftingCompass aria-hidden="true" />}
        <span className="gw-num">{label ?? 'Fija la escala'}</span>
      </button>
      {open && <ScalePopover id={popoverId} page={page} onSaved={setNote} />}
      {note && (
        <p className="gw-scale__note" role="status">
          {note}
        </p>
      )}
    </>
  );
}
