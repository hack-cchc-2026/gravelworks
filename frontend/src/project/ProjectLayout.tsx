import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { BackNav } from '../app/BackNav';
import { paths } from '../app/paths';
import { ProjectStages, ProjectTabs } from '../screens/ProjectTabs';
import './project.css';

/** The two slots of the head. They are DOM nodes owned by the layout; the tabs fill them through portals. */
type Slots = { actions: HTMLElement | null; note: HTMLElement | null };

const SlotsContext = createContext<Slots>({ actions: null, note: null });

/**
 * Parent route of the project: one head (back button, name, stages, tabs, note and actions) that stays mounted while the
 * tab changes, and the tab itself below it. The editor of a sheet is full screen and lives outside of it.
 */
export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [note, setNote] = useState<HTMLElement | null>(null);

  return (
    <div className="gw-page gw-project">
      <div className="gw-project__bar">
        <BackNav back={{ to: paths.projects(), label: 'Volver a proyectos' }} className="gw-project__title">
          <h1>{project.data?.name ?? (project.isError ? 'Proyecto' : <span className="gw-skeleton gw-skeleton--title" style={{ width: 260 }} />)}</h1>
        </BackNav>
        <ProjectStages projectId={projectId} />
        <ProjectTabs projectId={projectId} />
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

/** Buttons of the current tab, shown at the right end of the project head. Renders nothing outside the layout. */
export function ProjectActions({ children }: { children: ReactNode }) {
  const { actions } = useContext(SlotsContext);
  return actions ? createPortal(children, actions) : null;
}

/** A short note of the current tab, shown in the tabs row of the project head. Renders nothing outside the layout. */
export function ProjectNote({ children }: { children: ReactNode }) {
  const { note } = useContext(SlotsContext);
  return note ? createPortal(children, note) : null;
}
