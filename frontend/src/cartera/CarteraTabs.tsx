import { ProjectsViewTabs } from '../publicos/ViewTabs';

/** The views of the Proyectos page, from the list and from Equipo: the same navigation as Proyectos públicos. */
export function CarteraTabs({ showEquipo }: { showEquipo: boolean }) {
  return <ProjectsViewTabs showEquipo={showEquipo} />;
}
