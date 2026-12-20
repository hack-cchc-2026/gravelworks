import type { ReviewFeedback } from '../api/cubicacion';
import { feedbackSummary } from './format';
import { feedbackStates } from './feedbackState';
import { useChildRevisions } from './queries';

/** The corrections of one partida across revisions: pending ones and the revision each was sent in. */
export function CorrectionHistory({ projectId, revisionId, feedback }: { projectId: string; revisionId: string; feedback: readonly ReviewFeedback[] }) {
  const states = feedbackStates(useChildRevisions(projectId, revisionId), feedback);
  if (feedback.length === 0) return null;
  return (
    <details className="gw-cub__history">
      <summary>
        Historial de correcciones <span className="gw-muted">({feedback.length})</span>
      </summary>
      <ol className="gw-cub__history-list" aria-label="Historial de correcciones de la partida">
        {[...feedback].reverse().map((fb) => {
          const state = states.get(fb.id);
          return (
            <li key={fb.id} className="gw-cub__history-item">
              <span className="gw-wrap">{feedbackSummary(fb)}</span>
              <span className="gw-muted gw-cub__history-meta">
                {new Date(fb.created_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                {' · '}
                {state?.sent ? `Enviada en la revisión ${state.revisionNumber}` : 'Pendiente de enviar'}
              </span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
