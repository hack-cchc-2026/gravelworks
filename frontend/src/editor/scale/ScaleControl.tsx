import { Check, DraftingCompass, Ruler } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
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
 * below itself.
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

  const tone = label ? 'gw-chip--accent' : 'gw-scale__chip--missing';
  const Icon = label ? Ruler : DraftingCompass;

  return (
    <div className="gw-menu-anchor">
      <button
        type="button"
        className={`gw-chip ${tone} gw-scale__chip`}
        aria-label={label ? `Escala: ${label}` : 'Fija la escala'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        title={label ? 'Cambiar la escala de la hoja' : 'La hoja no tiene escala: las longitudes y áreas no se miden'}
        onMouseDown={keepFocus}
        onClick={toggle}
      >
        <Icon aria-hidden="true" />
        <span className="gw-chip__value">{label ?? 'Fija la escala'}</span>
      </button>
      {open && <ScalePopover id={popoverId} page={page} onSaved={setNote} />}
      {/* The toolbar is transformed, so a fixed toast inside it would move with it: it goes to the body. */}
      {note &&
        createPortal(
          <div className="gw-toast-region">
            <div className="gw-toast" role="status">
              <Check aria-hidden="true" />
              {note}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
