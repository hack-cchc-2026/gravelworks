import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Page } from '../api/types';
import { findPreset, ratioLabel, scaleLabel } from '../editor/scale/presets';
import { useScaleStore } from '../editor/scale/store';

const STATUS_LABEL: Record<Page['status'], string> = {
  pending: 'Procesando',
  ready: 'Lista',
  failed: 'Con error',
};

/**
 * The parts of a sheet's name: its code («A-101»), when the name starts with one, and its
 * revision («rev. B»), when the name carries one in brackets.
 */
export function sheetNameParts(name: string): { code: string; revision: string | null } {
  const code = /^[A-Za-z]{1,4}[-.]?\d[\w.-]*/.exec(name.trim())?.[0] ?? name.trim();
  const revision = /\((rev\.?\s*[^)]+)\)/i.exec(name)?.[1].trim() ?? null;
  return { code, revision };
}

/** The scale in a few characters: the preset's label or «1:N»; null without one. */
function shortScale(scale: Page['scale']): string | null {
  if (!scale || !(scale.value > 0) || !Number.isFinite(scale.value)) return null;
  return findPreset(scale.value)?.label ?? ratioLabel(scale.value);
}

/**
 * The sheet in the top-left corner of the canvas: a compact chip, «A-101 · 1:100» (or
 * «A-101 · sin escala»), that opens the sheet's details: the full name, the revision, the
 * scale with its change, and the status. Esc and a click outside close it; the focus goes back
 * to the chip.
 */
export function SheetChip({ page, editScale = true }: { page: Page | undefined; editScale?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const detailsId = useId();

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (!page) return null;
  const { code, revision } = sheetNameParts(page.name);
  const scale = shortScale(page.scale);
  const fullScale = scaleLabel(page.scale);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function changeScale() {
    setOpen(false);
    useScaleStore.getState().openPopover();
  }

  return (
    <div className="gw-sheet-chip" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="gw-sheet-chip__button"
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        aria-label={`${page.name} · ${scale ?? 'sin escala'}`}
        title={page.name}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="gw-sheet-chip__text">
          <strong>{code}</strong> · {scale ?? 'sin escala'}
        </span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={detailsId} className="gw-menu gw-sheet-chip__details" role="dialog" aria-label="Datos de la hoja">
          <p className="gw-sheet-chip__name">{page.name}</p>
          <dl className="gw-sheet-chip__rows">
            {revision && (
              <div>
                <dt>Revisión</dt>
                <dd>{revision}</dd>
              </div>
            )}
            <div>
              <dt>Escala</dt>
              <dd>{fullScale ?? 'Sin escala'}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{STATUS_LABEL[page.status]}</dd>
            </div>
          </dl>
          {editScale && (
            <button type="button" className="gw-btn gw-btn--sm gw-sheet-chip__action" onClick={changeScale}>
              {fullScale ? 'Cambiar escala' : 'Fijar escala'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
