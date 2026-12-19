import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { OverflowMenu } from '../ui/OverflowMenu';

type ConfirmPromptProps = {
  /** Accessible name of the confirmation. */
  dialogLabel: string;
  /** What is about to happen, in a sentence. */
  message: string;
  /** Short text of the confirming button (three words at most). */
  confirmLabel: string;
  /** `danger` for something that deletes. */
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * A confirmation in the same place as what asked for it (`role="alertdialog"`), with «Cancelar» and the confirming
 * button. The focus goes to «Cancelar» when it opens; Esc cancels.
 */
export function ConfirmPrompt({ dialogLabel, message, confirmLabel, tone = 'danger', onConfirm, onCancel }: ConfirmPromptProps) {
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div
      role="alertdialog"
      aria-label={dialogLabel}
      aria-describedby={messageId}
      className={tone === 'danger' ? 'gw-cot__confirm' : 'gw-cot__confirm is-primary'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <p id={messageId}>{message}</p>
      <div className="gw-cot__confirm-actions">
        <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={tone === 'danger' ? 'gw-btn gw-btn--sm gw-btn--danger-solid' : 'gw-btn gw-btn--sm gw-btn--primary'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

type ConfirmActionProps = Omit<ConfirmPromptProps, 'onCancel'> & {
  /** The button that asks. It is replaced by the confirmation while this is open. */
  triggerLabel: string;
  triggerClassName?: string;
  /** Accessible name when the visible text alone does not say which row it is for. */
  triggerAriaLabel?: string;
  triggerIcon?: ReactNode;
};

/** A button that does not act at once: it opens a `ConfirmPrompt` in its place and gets the focus back when cancelled. */
export function ConfirmAction({ triggerLabel, triggerClassName = 'gw-btn gw-btn--text gw-btn--sm', triggerAriaLabel, triggerIcon, onConfirm, ...prompt }: ConfirmActionProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open && wasOpen.current) triggerRef.current?.focus();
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
    <ConfirmPrompt
      {...prompt}
      onCancel={() => setOpen(false)}
      onConfirm={() => {
        setOpen(false);
        onConfirm();
      }}
    />
  );
}

type RowActionsProps = {
  /** What the row is, for the accessible names: «Más acciones de Cerámica». */
  name: string;
  /** Without it the menu has only the removal. */
  onEdit?: () => void;
  removeLabel: string;
  removeMessage: string;
  removeConfirmLabel: string;
  onRemove: () => void;
};

/**
 * The «⋮» menu of a row or head: edit and remove. Removing asks first, in the place of the menu, and the focus returns
 * to the button when it is cancelled.
 */
export function RowActions({ name, onEdit, removeLabel, removeMessage, removeConfirmLabel, onRemove }: RowActionsProps) {
  const [removing, setRemoving] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const wasRemoving = useRef(false);

  useEffect(() => {
    if (!removing && wasRemoving.current) buttonRef.current?.focus();
    wasRemoving.current = removing;
  }, [removing]);

  if (removing) {
    return (
      <ConfirmPrompt
        dialogLabel={`${removeLabel} ${name}`}
        message={removeMessage}
        confirmLabel={removeConfirmLabel}
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          onRemove();
        }}
      />
    );
  }
  return (
    <OverflowMenu
      label={`Más acciones de ${name}`}
      buttonRef={buttonRef}
      items={[
        onEdit && { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: onEdit },
        { label: removeLabel, icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => setRemoving(true) },
      ]}
    />
  );
}
