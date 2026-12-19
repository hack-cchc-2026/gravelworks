import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { BackNav } from '../app/BackNav';
import { paths } from '../app/paths';
import { useCompactBar } from '../app/useMediaQuery';
import { ProjectStages, ProjectTabs } from '../screens/ProjectTabs';
import { OverflowMenu, type OverflowMenuProps } from '../ui/OverflowMenu';
import './project.css';

/** The two slots of the head. They are DOM nodes owned by the layout; the tabs fill them through portals. */
type Slots = { actions: HTMLElement | null; note: HTMLElement | null };

const SlotsContext = createContext<Slots>({ actions: null, note: null });

/**
 * Parent route of the project: one head (back button, name, stages, tabs, note and actions) that stays mounted while the
 * tab changes, and the tab itself below it. The editor of a sheet is full screen and lives outside of it.
 *
 * Below 720 px (COMPACT_BAR_QUERY) the same head goes in two rows, by CSS only: the name and one ⋮ with the actions of
 * the tab, and under them Resumen, the stages and the tabs on one line that scrolls sideways.
 */
export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [note, setNote] = useState<HTMLElement | null>(null);
  const nav = useRef<HTMLDivElement>(null);
  const compact = useCompactBar();
  const { pathname } = useLocation();

  // On a phone the strip scrolls: the current tab (or Resumen) is brought into it each time the route changes.
  useEffect(() => {
    if (!compact) return;
    const current =
      nav.current?.querySelector<HTMLElement>('.gw-project-tabs [aria-current="page"]') ??
      nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [compact, pathname]);

  return (
    <div className="gw-page gw-project">
      <div className="gw-project__bar">
        <BackNav back={{ to: paths.projects(), label: 'Volver a proyectos' }} className="gw-project__title">
          <h1 title={project.data?.name}>{project.data?.name ?? (project.isError ? 'Proyecto' : <span className="gw-skeleton gw-skeleton--title" style={{ width: 260 }} />)}</h1>
        </BackNav>
        <div ref={nav} className="gw-project__nav" data-testid="project-nav">
          <ProjectStages projectId={projectId} />
          <ProjectTabs projectId={projectId} />
        </div>
        <div ref={setNote} className="gw-project__note gw-muted" aria-live="polite" data-testid="project-note" />
        <div ref={setActions} className="gw-project__actions" data-testid="project-actions" />
      </div>

      {project.isError ? (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(project.error)}</span>
          <button type="button" className="gw-btn" onClick={() => void project.refetch()}>
            Reintentar
          </button>
        </div>
      ) : (
        <SlotsContext.Provider value={{ actions, note }}>
          <Outlet />
        </SlotsContext.Provider>
      )}
    </div>
  );
}

type ProjectActionsProps = {
  /** The buttons of the tab, as they show on a wide screen. */
  children: ReactNode;
  /**
   * The same actions as options of one ⋮, for a phone (below 720 px), where the head keeps its first row for the
   * name. Every action of `children` is here, with its confirmation, link or download. Without it, the children stay.
   */
  compactItems?: OverflowMenuProps['items'];
};

/** Buttons of the current tab, shown at the right end of the project head. Renders nothing outside the layout. */
export function ProjectActions({ children, compactItems }: ProjectActionsProps) {
  const { actions } = useContext(SlotsContext);
  const compact = useCompactBar();
  if (!actions) return null;
  return createPortal(compact && compactItems ? <OverflowMenu items={compactItems} /> : children, actions);
}

/** A short note of the current tab, shown in the tabs row of the project head. Renders nothing outside the layout. */
export function ProjectNote({ children }: { children: ReactNode }) {
  const { note } = useContext(SlotsContext);
  return note ? createPortal(children, note) : null;
}
