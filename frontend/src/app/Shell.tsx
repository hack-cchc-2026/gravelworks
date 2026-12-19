import { Link, NavLink, Outlet, useMatches } from 'react-router-dom';
import { IS_MOCK } from '../api';
import { AskButton } from '../assistant/AskButton';
import { HelpButton } from '../help/HelpButton';
import { SearchBox } from '../search/SearchBox';
import { InAppHistoryProvider } from './InAppHistoryProvider';
import { paths } from './paths';
import './shell.css';

/** `assistant`: the screen mounts the assistant, so the header offers «Preguntar». */
type RouteHandle = { fullBleed?: boolean; assistant?: boolean };

/** App frame: top bar and the routed screen. The editor uses the full viewport. */
export function Shell() {
  const matches = useMatches();
  const fullBleed = matches.some((match) => (match.handle as RouteHandle | undefined)?.fullBleed);
  const assistant = matches.some((match) => (match.handle as RouteHandle | undefined)?.assistant);

  return (
    <InAppHistoryProvider>
      <div className="gw-shell">
        <header className="gw-shell__bar">
          <Link to={paths.projects()} className="gw-shell__brand" aria-label="GravelWorks, ir a proyectos">
            <svg className="gw-logo" viewBox="0 0 32 32" aria-hidden="true">
              <rect className="gw-logo__tile" width="32" height="32" rx="9" />
              <path className="gw-logo__mark" d="M7 22.5 13 10l4.5 8 2.5-4 5 8.5z" />
            </svg>
            <span>GravelWorks</span>
          </Link>
          <nav className="gw-shell__nav" aria-label="Principal">
            <NavLink to={paths.projects()}>Proyectos</NavLink>
          </nav>
          {IS_MOCK && (
            <span className="gw-shell__mock" title="La app usa datos de ejemplo en memoria; nada se guarda.">
              Datos de ejemplo
            </span>
          )}
          <div className="gw-shell__tools">
            {/* «Preguntar» only on the views that mount the assistant; elsewhere nothing takes its place. */}
            {assistant && <AskButton />}
            <SearchBox />
            <HelpButton />
          </div>
        </header>
        <main className={fullBleed ? 'gw-shell__main gw-shell__main--bleed' : 'gw-shell__main'}>
          <Outlet />
        </main>
      </div>
    </InAppHistoryProvider>
  );
}
