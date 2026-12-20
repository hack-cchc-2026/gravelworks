import { EllipsisVertical, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { ESTADO_LABEL, ESTADOS, isEstado, type Estado } from './store';

type Props = {
  projectName: string;
  estado: Estado;
  responsable: string | null;
  /** People already in charge of some project, offered as suggestions. */
  suggestions: readonly string[];
  onEstado: (estado: Estado) => void;
  onResponsable: (responsable: string | null) => void;
  /** Opens the confirmation to delete the project; the menu closes first. */
  onDelete?: () => void;
};

/** The state and the person in charge of a project, edited from its row without opening it, and its deletion. */
export function RowMenu({ projectName, estado, responsable, suggestions, onEstado, onResponsable, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(responsable ?? '');
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function toggle() {
    if (!open) setDraft(responsable ?? '');
    setOpen(!open);
  }

  function saveResponsable() {
    const clean = draft.trim();
    if (clean !== (responsable ?? '')) onResponsable(clean === '' ? null : clean);
  }

  return (
    <div
      ref={root}
      className="gw-menu-anchor gw-project-row__menu"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="gw-icon-btn gw-icon-btn--sm"
        aria-label={`Opciones de ${projectName}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={toggle}
      >
        <EllipsisVertical aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="gw-menu gw-menu--end gw-menu--wide gw-project-row__popover">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-estado`}>
              Estado
            </label>
            <select
              id={`${id}-estado`}
              className="gw-select"
              value={estado}
              onChange={(event) => {
                if (isEstado(event.target.value)) onEstado(event.target.value);
              }}
            >
              {ESTADOS.map((option) => (
                <option key={option} value={option}>
                  {ESTADO_LABEL[option]}
                </option>
              ))}
            </select>
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-responsable`}>
              Responsable
            </label>
            <input
              id={`${id}-responsable`}
              className="gw-input"
              list={`${id}-people`}
              value={draft}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={saveResponsable}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  saveResponsable();
                  setOpen(false);
                  button.current?.focus();
                }
              }}
            />
            <datalist id={`${id}-people`}>
              {suggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          {onDelete && (
            <>
              <div role="separator" className="gw-menu__sep" />
              <button
                type="button"
                className="gw-menu__item gw-menu__item--danger"
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
              >
                <Trash2 aria-hidden="true" />
                Eliminar proyecto
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
