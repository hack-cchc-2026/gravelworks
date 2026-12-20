import { Layers } from 'lucide-react';
import { useId } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../app/paths';
import { useCubicaciones } from './queries';
import './plan-layer.css';

/**
 * What the plan shows: the manual takeoff of the project, or the shapes of one cubicación revision (read-only
 * unless it is a draft). Only revisions that have shapes to show are offered: drafts and completed ones. It
 * hides itself while the project has none.
 */
export function PlanLayerFilter({ projectId, pageId, revisionId }: { projectId: string; pageId: string; revisionId: string | null }) {
  const id = useId();
  const navigate = useNavigate();
  const revisions = useCubicaciones(projectId);
  const shown = (revisions.data ?? []).filter((revision) => revision.status === 'completed' || revision.status === 'draft' || revision.id === revisionId);
  if (shown.length === 0) return null;

  return (
    <label className="gw-plan-layer" htmlFor={id}>
      <Layers aria-hidden="true" />
      <span className="gw-plan-layer__label">Mostrar</span>
      <select
        id={id}
        className="gw-select"
        aria-label="Qué muestra el plano"
        value={revisionId ?? ''}
        onChange={(event) => {
          const next = event.target.value;
          navigate(next ? paths.pageMedicion(projectId, pageId, next) : paths.page(projectId, pageId));
        }}
      >
        <option value="">Medición a mano</option>
        {shown.map((revision) => (
          <option key={revision.id} value={revision.id}>
            Cubicación · revisión {revision.revision_number}
            {revision.status === 'draft' ? ' (borrador)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
