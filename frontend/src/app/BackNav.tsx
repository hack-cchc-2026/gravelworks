import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface Props {
  /** Where the round button goes, and its accessible name («Volver a …»). */
  back: { to: string; label: string };
  /** The screen's title, on the same line as the button. */
  children: ReactNode;
  className?: string;
}

/**
 * The only way back in the app: a small round icon button on the same line as the screen's title.
 * Never a text link with a chevron, and never on a row of its own.
 */
export function BackNav({ back, children, className }: Props) {
  return (
    <div className={className ? `gw-backnav ${className}` : 'gw-backnav'}>
      <Link to={back.to} className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled" aria-label={back.label} title={back.label}>
        <ChevronLeft aria-hidden="true" />
      </Link>
      {children}
    </div>
  );
}
