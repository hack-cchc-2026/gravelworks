import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { BackNav } from '../app/BackNav';
import { paths } from '../app/paths';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { useAssistantStore } from '../assistant/store';
import { ConditionsPanel } from '../conditions/ConditionsPanel';
import { ExportMenu } from '../export/ExportMenu';
import { useEditorFullscreen } from '../editor/fullscreen';
import { PlanViewer } from '../editor/PlanViewer';
import { useEvidenceCondition } from '../itemizado/useEvidenceCondition';
import { useCurrentStage } from '../project/useProjectNav';
import { useEditorLayoutStore } from './editorLayout';
import { SheetChip } from './SheetChip';
import { SIDE_PANEL_ID, SidePanelToggle } from './SidePanelToggle';
import { View3DLink } from './View3DLink';
import './screens.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useEditorView } from '../assistant/views/editor';
import { EdicionBar, RevisionScope } from '../cubicacion/Edicion';
import { PlanLayerFilter } from '../cubicacion/PlanLayerFilter';
import { useEdicionRevisionId } from '../cubicacion/useEdicionRevisionId';

/**
 * Editor of one sheet: conditions on the left, the plan in the middle and,
 * when open, the assistant on the right. The conditions panel can be hidden.
 * This is the frame only. Each feature owns its folder and mounts here:
 * the plan in src/editor (FE-04, FE-05, FE-07, FE-08) and the panel in
 * src/conditions (FE-06). Features should not need to edit this file.
 *
 * With `?cubicacion=<revision>` the same editor works on the partidas of that draft cubicación revision (INI-047):
 * a strip says so, the way back goes to the cubicación, and what would act on the manual takeoff of the project
 * (assistant, exports, 3D) is not offered. A revision that is not a draft (or whose status is still loading) is only
 * shown: its shapes on the plan and its partidas, without measuring, editing or closing.
 */
export function PageEditorScreen() {
  const edicion = useEdicionRevisionId();
  return edicion ? (
    <RevisionScope key={edicion} revisionId={edicion}>
      <PageEditor edicion={edicion} />
    </RevisionScope>
  ) : (
    <PageEditor edicion={null} />
  );
}

function PageEditor({ edicion }: { edicion: string | null }) {
  const { projectId = '', pageId = '' } = useParams();
  useViewAgent(useEditorView(projectId, pageId));
  const api = useApi();
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId) });
  // The same query as the strip (EdicionBar): only a draft is edited; until its status is known, nothing is.
  const revision = useQuery({
    queryKey: queryKeys.cubicacion(projectId, edicion ?? ''),
    queryFn: () => api.cubicacion.getRevision(projectId, edicion ?? ''),
    enabled: !!edicion,
  });
  const readOnly = !!edicion && revision.data?.status !== 'draft';
  useEvidenceCondition(projectId);
  const sideHidden = useEditorLayoutStore((state) => state.sideHidden);
  const assistantOpen = useAssistantStore((state) => state.isOpen);
  // The editor measures, so the assistant offers the prompts of its stage (Medir).
  const stage = useCurrentStage();
  useEditorFullscreen();

  const frame = ['gw-editor', sideHidden && 'gw-editor--side-hidden', !edicion && assistantOpen && 'gw-editor--assistant-open']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={frame}>
      <div className="gw-editor__bar">
        <BackNav
          className="gw-editor__nav"
          back={edicion ? { to: paths.cubicacionRevision(projectId, edicion), label: 'Volver a la cubicación' } : { to: paths.project(projectId), label: 'Volver a las hojas' }}
        >
          <SheetChip page={page.data} editScale={!edicion} />
        </BackNav>
        <PlanLayerFilter projectId={projectId} pageId={pageId} revisionId={edicion} />
      </div>
      <aside id={SIDE_PANEL_ID} className="gw-editor__side" aria-label="Partidas" hidden={sideHidden}>
        <ConditionsPanel projectId={projectId} pageId={pageId} readOnly={readOnly} />
      </aside>
      <section className="gw-editor__canvas" aria-label="Plano">
        <SidePanelToggle />
        {page.isError && (
          <div className="gw-alert" role="alert">
            {errorMessage(page.error)}
          </div>
        )}
        {page.isSuccess && <PlanViewer page={page.data} editScale={!edicion} readOnly={readOnly} />}
        {edicion ? (
          <div className="gw-float gw-float--top-right gw-editor__corner">
            <EdicionBar projectId={projectId} revisionId={edicion} pageId={pageId} readOnly={readOnly} />
          </div>
        ) : (
          <div className="gw-float gw-float--top-right gw-editor__corner">
            <View3DLink projectId={projectId} pageId={pageId} />
            <ExportMenu projectId={projectId} pageId={pageId} />
          </div>
        )}
      </section>
      {!edicion && <AssistantPanel projectId={projectId} pageId={pageId} stage={stage?.id} />}
    </div>
  );
}
