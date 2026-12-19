import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';

export type BarOptionsProps = {
  /** What goes inside; `close` shuts the panel and gives the focus back to the button (for the options that act once). */
  children: (close: () => void) => ReactNode;
};

/**
 * «Opciones» of the bar of the 3D view: a button that opens a panel anchored under it, with what is not the main thing
 * of the view. It is a disclosure, not a role=menu: the panel holds checkboxes and buttons that the person reaches
 * with Tab. It closes with Escape (the focus goes back to the button), with a click outside or when the focus leaves it.
 */
export function BarOptions({ children }: BarOptionsProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The focus goes back to the button in an effect: the render never reads the ref.
  const [back, setBack] = useState(0);
  const close = useCallback(() => {
    setOpen(false);
    setBack((count) => count + 1);
  }, []);

  useEffect(() => {
    if (back > 0) button.current?.focus();
  }, [back]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    close();
  };
  // Tab out of the panel (or out of the button) shuts it; a click on a part of it that takes no focus does not.
  const onBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (open && next && !root.current?.contains(next)) setOpen(false);
  };

  return (
    <div ref={root} className="gw-menu-anchor gw-vista3d__options" onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className="gw-btn gw-btn--sm gw-btn--text"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Más controles de la vista"
        onClick={() => setOpen((on) => !on)}
      >
        <SlidersHorizontal aria-hidden="true" />
        Opciones
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} role="group" aria-label="Opciones de la vista" className="gw-menu gw-menu--end gw-vista3d__options-panel">
          {children(close)}
        </div>
      )}
    </div>
  );
}
