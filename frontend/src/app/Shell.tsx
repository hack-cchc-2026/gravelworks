import { Link, Outlet, useMatches } from 'react-router-dom';
import { IS_MOCK } from '../api';
import { paths } from './paths';
import './shell.css';

type RouteHandle = { fullBleed?: boolean };

/** App frame: dark top bar and the routed screen. The editor uses the full viewport. */
export function Shell() {
  const matches = useMatches();
  const fullBleed = matches.some((match) => (match.handle as RouteHandle | undefined)?.fullBleed);

  return (
    <div className="gw-shell">
      <header className="gw-shell__bar">
        <Link to={paths.projects()} className="gw-shell__brand" aria-label="GravelWorks, ir a proyectos">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#2b2f36" />
            <path d="M7 22.5 13 10l4.5 8 2.5-4 5 8.5z" fill="#f5a524" />
          </svg>
          <span>GravelWorks</span>
        </Link>
        <nav className="gw-shell__nav" aria-label="Principal">
          <Link to={paths.projects()}>Proyectos</Link>
        </nav>
        {IS_MOCK && (
          <span className="gw-shell__mock" title="La app usa datos de ejemplo en memoria; nada se guarda.">
            Datos de ejemplo
          </span>
        )}
      </header>
      <main className={fullBleed ? 'gw-shell__main gw-shell__main--bleed' : 'gw-shell__main'}>
        <Outlet />
      </main>
    </div>
  );
}
