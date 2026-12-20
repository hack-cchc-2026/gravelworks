import { useEffect } from 'react';
import { Link, Outlet, useMatches } from 'react-router-dom';
import { AskButton } from '../assistant/AskButton';
import { AccessGate } from '../empresa/AccessGate';
import { OrgNav } from '../empresa/OrgNav';
import { useEdicionRevisionId } from '../cubicacion/useEdicionRevisionId';
import { EquipoNav } from '../equipo/EquipoNav';
import { HelpButton } from '../help/HelpButton';
import { PwaNotices } from '../pwa/PwaNotices';
import { SearchBox } from '../search/SearchBox';
import { conectarPanel } from '../subgerente/panel';
import { SubgerenteLink } from '../subgerente/SubgerenteLink';
import { TableroLink } from '../tablero/TableroLink';
import { InAppHistoryProvider } from './InAppHistoryProvider';
import { paths } from './paths';
import { ProjectSwitcher } from './ProjectSwitcher';
import { useCompactBar } from './useMediaQuery';
import './shell.css';

/** `assistant`: the screen mounts the assistant, so the header offers «Preguntar». */
type RouteHandle = { fullBleed?: boolean; assistant?: boolean };

/** App frame: top bar and the routed screen. The editor uses the full viewport. */
export function Shell() {
  // The panel of each view shows what the Orquestador proposes for the project, the same as the home.
  useEffect(() => conectarPanel(), []);
  const matches = useMatches();
  const fullBleed = matches.some((match) => (match.handle as RouteHandle | undefined)?.fullBleed);
  const revisionEdit = useEdicionRevisionId();
  const assistant = !(fullBleed && revisionEdit) && matches.some((match) => (match.handle as RouteHandle | undefined)?.assistant);
  // Phone-wide: the bar keeps its one row by folding the search into an icon (the rest is CSS).
  const compact = useCompactBar();

  return (
    <InAppHistoryProvider>
      <div className="gw-shell">
        <header className="gw-shell__bar">
          <Link to={paths.projects()} className="gw-shell__brand" aria-label="GravelWorks, ir a proyectos">
            <svg className="gw-logo" viewBox="0 0 32 32" aria-hidden="true">
              <rect className="gw-logo__tile" width="32" height="32" rx="9" />
              <path className="gw-logo__mark" d="M7 22.5 13 10l4.5 8 2.5-4 5 8.5z" />
            </svg>
            <span className="gw-shell__brand-name">GravelWorks</span>
          </Link>
          {/* Sample projects carry their «Ejemplo» tag inside the switcher, not in the bar. */}
          <ProjectSwitcher />
          <SubgerenteLink />
          <TableroLink />
          <div className="gw-shell__tools">
            {/* «Preguntar» only on the views that mount the assistant; elsewhere nothing takes its place. */}
            {assistant && <AskButton />}
            <SearchBox compact={compact} />
            <EquipoNav />
            <OrgNav />
            <HelpButton />
          </div>
        </header>
        <main className={fullBleed ? 'gw-shell__main gw-shell__main--bleed' : 'gw-shell__main'}>
          <AccessGate>
            <Outlet />
          </AccessGate>
        </main>
        <PwaNotices />
      </div>
    </InAppHistoryProvider>
  );
}
