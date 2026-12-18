import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { queryKeys, useProject } from '../api/queries';
import { BackNav } from '../app/BackNav';
import { paths } from '../app/paths';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { ConditionsPanel } from '../conditions/ConditionsPanel';
import { ExportMenu } from '../export/ExportMenu';
import { PlanViewer } from '../editor/PlanViewer';
import './screens.css';

/**
 * Editor of one sheet: conditions on the left, the plan in the middle.
 * This is the frame only. Each feature owns its folder and mounts here:
 * the plan in src/editor (FE-04, FE-05, FE-07, FE-08) and the panel in
 * src/conditions (FE-06). Features should not need to edit this file.
 */
export function PageEditorScreen() {
  const { projectId = '', pageId = '' } = useParams();
  const api = useApi();
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId) });
  const project = useProject(projectId);

  return (
    <div className="gw-editor">
      <div className="gw-editor__bar">
        <BackNav
          className="gw-editor__nav"
          back={{ to: paths.project(projectId), label: 'Volver a las hojas' }}
          trail={[{ to: paths.project(projectId), label: project.data?.name ?? 'Proyecto' }]}
        >
          <strong>{page.data?.name}</strong>
        </BackNav>
        {page.data && !page.data.scale && <span className="gw-badge">Sin escala</span>}
        <ExportMenu projectId={projectId} pageId={pageId} />
        <AssistantPanel projectId={projectId} pageId={pageId} />
      </div>
      <aside className="gw-editor__side" aria-label="Partidas">
        <ConditionsPanel projectId={projectId} pageId={pageId} />
      </aside>
      <section className="gw-editor__canvas" aria-label="Plano">
        {page.isError && (
          <div className="gw-alert" role="alert">
            {errorMessage(page.error)}
          </div>
        )}
        {page.isSuccess && <PlanViewer page={page.data} />}
      </section>
    </div>
  );
}
