import type { ReactNode } from 'react';

type ErrorAlertProps = {
  /** What went wrong, in plain words: the message `errorMessage` chooses by code, never the text of the server. */
  children: ReactNode;
  /** Tries again; without it the alert has no button. */
  onRetry?: () => unknown;
  /** The small button, inside a panel or a dialog. */
  small?: boolean;
};

/** An error that stops a view or a panel: one line that says what failed and, when it can be tried again, «Reintentar». */
export function ErrorAlert({ children, onRetry, small = false }: ErrorAlertProps) {
  return (
    <div className="gw-alert" role="alert">
      <span>{children}</span>
      {onRetry && (
        <button type="button" className={small ? 'gw-btn gw-btn--sm' : 'gw-btn'} onClick={() => void onRetry()}>
          Reintentar
        </button>
      )}
    </div>
  );
}
