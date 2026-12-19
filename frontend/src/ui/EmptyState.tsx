import type { ReactNode } from 'react';
import './empty-state.css';

type EmptyStateProps = {
  /** One line: what is missing, and what to do when the action does not say it. */
  children: ReactNode;
  /** A lucide icon, `aria-hidden`, before the text. */
  icon?: ReactNode;
  /** At most one action: the button or link that fills the view. */
  action?: ReactNode;
  /** Without its own card: inside a panel or a card that already has one. */
  plain?: boolean;
  /** «status» when it replaces content that was there, so a screen reader hears it. */
  role?: 'status';
};

/** What a view or a list shows when it has nothing: one line, an optional icon before it and one action after it. */
export function EmptyState({ children, icon, action, plain = false, role }: EmptyStateProps) {
  return (
    <div className={plain ? 'gw-empty-state' : 'gw-card gw-empty-state'} role={role}>
      {icon}
      <p className="gw-empty-state__text">{children}</p>
      {action}
    </div>
  );
}
