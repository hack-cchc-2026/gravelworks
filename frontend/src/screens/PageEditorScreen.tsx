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

/**
 * Editor of one sheet: conditions on the left, the plan in the middle and,
 * when open, the assistant on the right. The conditions panel can be hidden.
 * This is the frame only. Each feature owns its folder and mounts here:
 * the plan in src/editor (FE-04, FE-05, FE-07, FE-08) and the panel in
 * src/conditions (FE-06). Features should not need to edit this file.
 */
export function PageEditorScreen() {
  const { projectId = '', pageId = '' } = useParams();
  useViewAgent(useEditorView(projectId, pageId));
  const api = useApi();
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId) });
  useEvidenceCondition(projectId);
  const sideHidden = useEditorLayoutStore((state) => state.sideHidden);
  const assistantOpen = useAssistantStore((state) => state.isOpen);
  // The editor measures, so the assistant offers the prompts of its stage (Medir).
  const stage = useCurrentStage();
  useEditorFullscreen();

  const frame = ['gw-editor', sideHidden && 'gw-editor--side-hidden', assistantOpen && 'gw-editor--assistant-open']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={frame}>
      <div className="gw-editor__bar">
        <BackNav className="gw-editor__nav" back={{ to: paths.project(projectId), label: 'Volver a las hojas' }}>
          <SheetChip page={page.data} />
        </BackNav>
      </div>
      <aside id={SIDE_PANEL_ID} className="gw-editor__side" aria-label="Partidas" hidden={sideHidden}>
        <ConditionsPanel projectId={projectId} pageId={pageId} />
      </aside>
      <section className="gw-editor__canvas" aria-label="Plano">
        <SidePanelToggle />
        {page.isError && (
          <div className="gw-alert" role="alert">
            {errorMessage(page.error)}
          </div>
        )}
        {page.isSuccess && <PlanViewer page={page.data} />}
        <div className="gw-float gw-float--top-right gw-editor__corner">
          <View3DLink projectId={projectId} pageId={pageId} />
          <ExportMenu projectId={projectId} pageId={pageId} />
        </div>
      </section>
      <AssistantPanel projectId={projectId} pageId={pageId} stage={stage?.id} />
    </div>
  );
}
