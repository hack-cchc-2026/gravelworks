import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { PageActionsSlot, PageFiltersSlot } from '../app/PageActions';
import { ProjectsViewTabs } from '../publicos/ViewTabs';
import { PageHeader } from '../ui/PageHeader';

/**
 * The Proyectos section: Mis proyectos, Estudios, Equipo and Proyectos públicos. The title and the tabs mount once,
 * like the head of a project, so moving between the views does not redraw the menu; each view is a child route and
 * puts its own actions in the head with `PageActions`.
 */
export function ProyectosLayout() {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [filters, setFilters] = useState<HTMLDivElement | null>(null);
  return (
    <div className="gw-page gw-portfolio">
      <PageHeader
        title="Proyectos"
        actionsSlot={setSlot}
        parts={{ nav: { className: 'gw-viewbar' } }}
        nav={
          // The tabs and, at the right end of their row, the filters of the view: no row of their own.
          <>
            <ProjectsViewTabs />
            <div ref={setFilters} className="gw-viewbar__end" />
          </>
        }
      />
      <PageActionsSlot.Provider value={slot}>
        <PageFiltersSlot.Provider value={filters}>
          <Outlet />
        </PageFiltersSlot.Provider>
      </PageActionsSlot.Provider>
    </div>
  );
}
