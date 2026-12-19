import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

type ConfirmActionProps = {
  /** The button that asks. It is replaced by the confirmation while this is open. */
  triggerLabel: string;
  triggerClassName?: string;
  /** Accessible name when the visible text alone does not say which row it is for. */
  triggerAriaLabel?: string;
  triggerIcon?: ReactNode;
  /** Accessible name of the confirmation. */
  dialogLabel: string;
  /** What is about to happen, in a sentence. */
  message: string;
  /** Short text of the confirming button (three words at most). */
  confirmLabel: string;
  /** `danger` for something that deletes. */
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
};

/**
 * A button that does not act at once: it opens a confirmation in the same place (`role="alertdialog"`) with «Cancelar» and
 * the confirming button. Focus goes to «Cancelar» when it opens and back to the trigger when it is cancelled; Esc cancels.
 */
export function ConfirmAction(props: ConfirmActionProps) {
  const { triggerLabel, triggerClassName = 'gw-btn gw-btn--text gw-btn--sm', triggerAriaLabel, triggerIcon, dialogLabel, message, confirmLabel, tone = 'danger', onConfirm } = props;
  const [open, setOpen] = useState(false);
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) cancelRef.current?.focus();
    else if (wasOpen.current) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!open) {
    return (
      <button ref={triggerRef} type="button" className={triggerClassName} aria-label={triggerAriaLabel} onClick={() => setOpen(true)}>
        {triggerIcon}
        {triggerLabel}
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-label={dialogLabel}
      aria-describedby={messageId}
      className={tone === 'danger' ? 'gw-cot__confirm' : 'gw-cot__confirm is-primary'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <p id={messageId}>{message}</p>
      <div className="gw-cot__confirm-actions">
        <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={() => setOpen(false)}>
          Cancelar
        </button>
        <button
          type="button"
          className={tone === 'danger' ? 'gw-btn gw-btn--sm gw-btn--danger-solid' : 'gw-btn gw-btn--sm gw-btn--primary'}
          onClick={() => {
            setOpen(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
