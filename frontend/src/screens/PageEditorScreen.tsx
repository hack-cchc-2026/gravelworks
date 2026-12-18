import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { paths } from '../app/paths';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { ConditionsPanel } from '../conditions/ConditionsPanel';
import { ExportMenu } from '../export/ExportMenu';
import { PlanViewer } from '../editor/PlanViewer';
import { useEvidenceCondition } from '../itemizado/useEvidenceCondition';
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
  useEvidenceCondition(projectId);

  return (
    <div className="gw-editor">
      <div className="gw-editor__bar">
        <Link
          to={paths.project(projectId)}
          className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled"
          aria-label="Volver a las hojas"
          title="Volver a las hojas"
        >
          <ChevronLeft aria-hidden="true" />
        </Link>
        <strong>{page.data?.name}</strong>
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
