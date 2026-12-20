import type { ReactNode } from 'react';
import { Building2, Calculator, Gavel, LayoutDashboard, Ruler } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { tabGroups, tabOfPath, tabPath } from '../project/stages';
import { useProjectNav } from '../project/useProjectNav';
import './screens.css';

/**
 * The navigation of the project as one segmented control: the summary first, when there is one (a link, marked with
 * aria-current="page" when it is the current view), then the stages (the stage of the current route is pressed).
 */
/** One icon per stage, so the four places of a project read at a glance. */
const STAGE_ICON: Record<string, ReactNode> = {
  medir: <Ruler aria-hidden="true" />,
  presupuestar: <Calculator aria-hidden="true" />,
  licitar: <Gavel aria-hidden="true" />,
  desarrollar: <Building2 aria-hidden="true" />,
};

export function ProjectStages({ projectId }: { projectId: string }) {
  const { overview, stages, current } = useProjectNav();
  const navigate = useNavigate();
  return (
    <div className="gw-segmented gw-project-stages" role="group" aria-label="Etapas del proyecto">
      {overview && (
        <NavLink to={tabPath(projectId, overview)}>
          <LayoutDashboard aria-hidden="true" />
          {overview.label}
        </NavLink>
      )}
      {stages.map((stage) => (
          <button
            key={stage.id}
            type="button"
            aria-pressed={stage.id === current?.id}
            onClick={() => {
              // The stage already open stays where it is: a click does not take you off your tab.
              if (stage.id !== current?.id) navigate(tabPath(projectId, stage.tabs[0]));
            }}
          >
            {STAGE_ICON[stage.id]}
            {stage.label}
          </button>
        ))}
    </div>
  );
}

/**
 * Tabs of the current stage. The stages and their tabs come from project/stages.ts; a tab shows only when its
 * route exists. Tabs that go together show as one group (INI-108): the row lists the groups, and a second, smaller
 * row lists the tabs of the group open. The current one is marked with aria-current="page".
 */
export function ProjectTabs({ projectId }: { projectId: string }) {
  const { current } = useProjectNav();
  const { pathname } = useLocation();
  // On the summary, or outside any stage, there are no tabs: no empty pill either.
  if (!current) return null;
  const groups = tabGroups(current);
  const tab = tabOfPath(pathname, current);
  const open = groups.find((group) => tab !== null && group.tabs.includes(tab));
  return (
    <>
      <nav className="gw-tabs gw-project-tabs" aria-label="Secciones del proyecto">
        {groups.map((group) =>
          group.tabs.length === 1 ? (
            // A deeper route (the licitación, inside the itemizado) keeps its tab marked; the index only matches itself.
            <NavLink key={group.tabs[0]!.segment} to={tabPath(projectId, group.tabs[0]!)} end={group.tabs[0]!.segment === ''}>
              {group.label}
            </NavLink>
          ) : (
            <Link key={group.label} to={tabPath(projectId, group.tabs[0]!)} aria-current={group === open ? 'page' : undefined}>
              {group.label}
            </Link>
          ),
        )}
      </nav>
      {open && open.tabs.length > 1 && (
        <nav className="gw-tabs gw-project-tabs gw-project-subtabs" aria-label={`Vistas de ${open.label}`}>
          {open.tabs.map((item) => (
            <NavLink key={item.segment} to={tabPath(projectId, item)}>
              {item.label}
            </NavLink>
          ))}
        </nav>
      )}
    </>
  );
}
