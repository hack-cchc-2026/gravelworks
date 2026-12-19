import { useParams } from 'react-router-dom';
import { ProjectLayout } from '../../project/ProjectLayout';
import { AssistantPanel } from '../AssistantPanel';

/**
 * The agent of a view of the project: the same panel as the editor, beside the page (a drawer when the screen is
 * narrow). It has no model behind it, so it answers the questions of the open view from the data of the project and
 * never asks the API anything. The project layout is untouched: it is a sibling, not a parent.
 */
export function ViewAgentPanel() {
  const { projectId = '' } = useParams();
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
