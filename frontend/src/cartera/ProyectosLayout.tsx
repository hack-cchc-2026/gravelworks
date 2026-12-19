import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { PageActionsSlot } from '../app/PageActions';
import { ProjectsViewTabs } from '../publicos/ViewTabs';

/**
 * The Proyectos section: Mis proyectos, Estudios, Equipo and Proyectos públicos. The title and the tabs mount once,
 * like the head of a project, so moving between the views does not redraw the menu; each view is a child route and
 * puts its own actions in the head with `PageActions`.
 */
export function ProyectosLayout() {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <h1>Proyectos</h1>
        <div ref={setSlot} className="gw-page__actions" />
      </div>
      <ProjectsViewTabs />
      <PageActionsSlot.Provider value={slot}>
        <Outlet />
      </PageActionsSlot.Provider>
    </div>
  );
}
