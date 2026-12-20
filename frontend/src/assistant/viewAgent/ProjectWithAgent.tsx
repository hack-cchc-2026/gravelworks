import { useParams } from 'react-router-dom';
import { CopilotoBubble } from '../../copiloto/CopilotoBubble';
import { CopilotoDock } from '../../copiloto/CopilotoDock';
import { useCopilotoRoute } from '../../copiloto/context';
import { ProjectLayout } from '../../project/ProjectLayout';
import { AssistantPanel } from '../AssistantPanel';

/**
 * The agent of a view of the project: the same panel as the editor, beside the page (a drawer when the screen is
 * narrow). In Cubicación, Itemizado (the study) and Propuesta it is the copiloto of the project, with a model behind it (spec 013). In the
 * other views it has no model: it answers the questions of the open view from the data of the project and never asks
 * the API anything. The project layout is untouched: it is a sibling, not a parent.
 */
export function ViewAgentPanel() {
  const { projectId = '' } = useParams();
  const route = useCopilotoRoute();
  if (route) {
    return (
      <>
        <CopilotoDock key={projectId} projectId={projectId} route={route} />
        {/* Hard to miss: a floating button opens the same panel as «Preguntar». */}
        <CopilotoBubble projectId={projectId} />
      </>
    );
  }
  return <AssistantPanel projectId={projectId} pageId="" backend={false} placement="dock" />;
}

/** The route element of the project: its layout, with the agent next to it. */
export function ProjectWithAgent() {
  return (
    <div className="gw-agent-frame">
      <div className="gw-agent-frame__page">
        <ProjectLayout />
      </div>
      <ViewAgentPanel />
    </div>
  );
}
