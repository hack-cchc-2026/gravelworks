import type { ReactNode } from 'react';
import { Building2, Calculator, Gavel, LayoutDashboard, Ruler } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { tabPath } from '../project/stages';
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
 * route exists. NavLink marks the current one with aria-current="page".
 */
export function ProjectTabs({ projectId }: { projectId: string }) {
  const { current } = useProjectNav();
  // On the summary, or outside any stage, there are no tabs: no empty pill either.
  if (!current) return null;
  return (
    <nav className="gw-tabs gw-project-tabs" aria-label="Secciones del proyecto">
      {current.tabs.map((tab) => (
        // A deeper route (the licitación, inside the itemizado) keeps its tab marked; the index only matches itself.
        <NavLink key={tab.segment} to={tabPath(projectId, tab)} end={tab.segment === ''}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
