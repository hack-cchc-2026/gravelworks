import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons at the foot. */
  foot: ReactNode;
  wide?: boolean;
  /** An alertdialog, for what asks before deleting. */
  alert?: boolean;
};

/**
 * Dialog of the management tab, on `gw-dialog`. The focus moves into it and returns to where it was, Esc closes
 * and Tab stays inside. Not a `<dialog>`: it does not need `showModal`, so it also works where that is missing.
 */
export function Modal({ title, onClose, children, foot, wide = false, alert = false }: Props) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    // The first field or button of the body; the dialog itself when there is none.
    const first = dialog?.querySelector<HTMLElement>('.gw-dialog__body input:not(:disabled), .gw-dialog__body select:not(:disabled), .gw-dialog__body textarea:not(:disabled)');
    (first ?? dialog)?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = ref.current;
      if (!dialog) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      const outside = !dialog.contains(current) || current === dialog;
      if (event.shiftKey && (current === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return createPortal(
    <div className="gw-dialog-backdrop">
      <div ref={ref} className={wide ? 'gw-dialog gw-dialog--wide' : 'gw-dialog'} role={alert ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="gw-dialog__head gw-gest__dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="gw-dialog__body">{children}</div>
        <div className="gw-dialog__foot">{foot}</div>
      </div>
    </div>,
    document.body,
  );
}

type ConfirmProps = {
  title: string;
  message: string;
  /** The label of the button that deletes: two or three words. */
  action: string;
  onConfirm: () => void;
  onClose: () => void;
};

/** Asks before deleting. The focus starts on «Cancelar», so a stray Enter does not delete. */
export function ConfirmDelete({ title, message, action, onConfirm, onClose }: ConfirmProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <Modal
      title={title}
      alert
      onClose={onClose}
      foot={
        <>
          <button ref={cancel} type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="gw-btn gw-btn--danger-solid" onClick={onConfirm}>
            {action}
          </button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}
