import { ChevronLeft } from 'lucide-react';
import { useEffect, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useInAppHistory } from './inAppHistory';

interface Props {
  /**
   * Where the round button goes when there is no screen of the app to go back to (the person came in by a link, a
   * typed URL, a reload or a new tab), and its accessible name («Volver a …»).
   */
  back: { to: string; label: string };
  /** The screen's title, on the same line as the button. */
  children: ReactNode;
  className?: string;
}

/**
 * The only way back in the app: a small round icon button on the same line as the screen's title.
 * Never a text link with a chevron, and never on a row of its own.
 *
 * It goes back to the screen the person came from (the itemizado that opened a sheet, not the sheets), skipping the
 * entries of this same screen, like the tabs of a project. Without such a screen it goes to `back.to`. It stays a link
 * to `back.to`, so opening it in a new tab still works.
 */
export function BackNav({ back, children, className }: Props) {
  const history = useInAppHistory();
  const { key } = useLocation();
  const navigate = useNavigate();

  useEffect(() => history?.mark(key, back.to), [history, key, back.to]);

  function goBack(event: MouseEvent<HTMLAnchorElement>) {
    // A click with a modifier (new tab, new window) or with another button is left to the link.
    if (event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    const steps = history?.stepsBack(key, back.to) ?? null;
    if (steps === null) return;
    event.preventDefault();
    void navigate(-steps);
  }

  return (
    <div className={className ? `gw-backnav ${className}` : 'gw-backnav'}>
      <Link to={back.to} onClick={goBack} className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled" aria-label={back.label} title={back.label}>
        <ChevronLeft aria-hidden="true" />
      </Link>
      {children}
    </div>
  );
}
