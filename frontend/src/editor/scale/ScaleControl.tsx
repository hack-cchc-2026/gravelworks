import { Check, Ruler } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Page } from '../../api/types';
import { keepFocus } from '../keepFocus';
import { scaleLabel } from './presets';
import { ScalePopover } from './ScalePopover';
import { holdScaleSession, useScaleStore } from './store';
import './scale.css';

const NOTE_MS = 2500;

/**
 * Scale of the sheet in the plan rail: the ruler over the scale, or over «—» when the sheet
 * has none (then named «Fija la escala»). Like every other button of the rail, no tone of its
 * own. It opens the popover beside the plan rail, to its left (editor/editor.css).
 *
 * The chip itself uses neither the plan view nor the query client: the toolbar
 * is also rendered while the image loads, outside the view context.
 */
export function ScaleControl({ page }: { page: Page }) {
  const open = useScaleStore((state) => state.open);
  const note = useScaleStore((state) => state.note);
  const chipRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const label = scaleLabel(page.scale);

  // The popover closes when the sheet changes or the editor is left, not when the toolbar remounts.
  useEffect(() => holdScaleSession(page.id), [page.id]);

  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => useScaleStore.getState().setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  function toggle() {
    const store = useScaleStore.getState();
    if (store.open) store.close();
    else {
      store.setNote(null);
      store.openPopover();
    }
  }

  return (
    <div className="gw-menu-anchor">
      <button
        ref={chipRef}
        type="button"
        className="gw-viewer__tool gw-scale__chip"
        aria-label={label ? `Escala: ${label}` : 'Fija la escala'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        title={label ? 'Cambiar la escala de la hoja' : 'La hoja no tiene escala: las longitudes y áreas no se miden'}
        onMouseDown={keepFocus}
        onClick={toggle}
      >
        <Ruler aria-hidden="true" />
        <span className="gw-toolbar__label">{label ?? '—'}</span>
      </button>
      {open && <ScalePopover id={popoverId} page={page} onReturnFocus={() => chipRef.current?.focus()} />}
      {/* The canvas clips what overflows it and the rail is a stacking context: the toast goes to the body. */}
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
