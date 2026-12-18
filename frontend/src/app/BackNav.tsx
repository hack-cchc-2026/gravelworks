import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface Crumb {
  label: ReactNode;
  to: string;
}

interface Props {
  /** Where the round button goes, and its accessible name («Volver a …»). */
  back: { to: string; label: string };
  /** Ancestors of the current screen, outermost first. */
  trail: Crumb[];
  /** The current screen's title, when it sits on the same line (the editor bar). */
  children?: ReactNode;
  className?: string;
}

/**
 * The only way back in the app: a small round icon button plus the breadcrumb of the screens above.
 * Never a text link with a chevron.
 */
export function BackNav({ back, trail, children, className }: Props) {
  return (
    <nav className={className ? `gw-backnav ${className}` : 'gw-backnav'} aria-label="Ruta">
      <Link to={back.to} className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled" aria-label={back.label} title={back.label}>
        <ChevronLeft aria-hidden="true" />
      </Link>
      <ol className="gw-crumbs">
        {trail.map((crumb) => (
          <li key={crumb.to}>
            <Link to={crumb.to} title={typeof crumb.label === 'string' ? crumb.label : undefined}>
              {crumb.label}
            </Link>
          </li>
        ))}
        {children && <li aria-current="page">{children}</li>}
      </ol>
    </nav>
  );
}
