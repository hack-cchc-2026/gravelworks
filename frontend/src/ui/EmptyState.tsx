import type { ReactNode } from 'react';
import './empty-state.css';

type EmptyStateProps = {
  /** One line: what is missing, and what to do when the action does not say it. */
  children: ReactNode;
  /** A lucide icon, `aria-hidden`, before the text. */
  icon?: ReactNode;
  /** At most one action: the button or link that fills the view. */
  action?: ReactNode;
  /** Without its own card: inside a panel or a card that already has one, which gives it its padding. */
  plain?: boolean;
  /** The class of the section it sits in, for its padding: `.gw-inm__empty`. */
  className?: string;
  /** «status» when it replaces content that was there, so a screen reader hears it. */
  role?: 'status';
};

/** What a view or a list shows when it has nothing: one line, an optional icon before it and one action after it. */
export function EmptyState({ children, icon, action, plain = false, className, role }: EmptyStateProps) {
  return (
    <div className={[plain ? '' : 'gw-card', 'gw-empty-state', className].filter(Boolean).join(' ')} role={role}>
      {icon}
      <p className="gw-empty-state__text">{children}</p>
      {action}
    </div>
  );
}
