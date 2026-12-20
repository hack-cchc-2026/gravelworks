import { useId, type ReactNode } from 'react';
import { Modal } from '../gestion/Modal';

type FormDialogProps = {
  title: string;
  submitLabel: string;
  onClose: () => void;
  /** Renders the form with the given id; its own buttons stay out, the foot of the dialog submits it. */
  children: (formId: string) => ReactNode;
  wide?: boolean;
};

/** A form of a request in a dialog, with «Cancelar» and the submit button at the foot. */
export function FormDialog({ title, submitLabel, onClose, children, wide }: FormDialogProps) {
  const formId = useId();
  return (
    <Modal
      title={title}
      wide={wide}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="gw-btn gw-btn--primary">
            {submitLabel}
          </button>
        </>
      }
    >
      {children(formId)}
    </Modal>
  );
}
