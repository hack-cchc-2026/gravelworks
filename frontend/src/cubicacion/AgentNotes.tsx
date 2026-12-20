import type { CubicacionRevisionDocument } from '../api/cubicacion';
import { plural } from './manifestFormat';

/**
 * What the agent says about its own run, as the backend returns it: the questions it leaves open, its checks, the
 * limitations of the run and of each source, and the quality checks not tied to one partida (those show in the
 * partida itself). Read-only: the person answers with feedback on a partida or by asking for a new revision.
 */
export function AgentNotes({ doc }: { doc: CubicacionRevisionDocument }) {
  const questions = doc.open_questions;
  const checks = doc.checks;
  const limitations = [
    ...doc.summary.limitations.map((text) => ({ text, source: null as string | null })),
    ...doc.sources.flatMap((source) => (source.limitations ?? []).map((text) => ({ text, source: source.path }))),
  ];
  const qualityNotes = (doc.quality?.checks ?? []).filter((check) => !check.item_id);
  const total = questions.length + checks.length + limitations.length + qualityNotes.length;

  return (
    <details className="gw-card gw-card--pad gw-cub__notes" aria-label="Observaciones del agente">
      <summary className="gw-cub__notes-summary">
        <span>Observaciones del agente</span>
        <span className="gw-muted">{total === 0 ? 'Sin observaciones' : plural(total, 'observación', 'observaciones')}</span>
      </summary>
      {total === 0 ? (
        <p className="gw-muted gw-wrap">El agente no dejó preguntas, controles ni limitaciones en esta corrida.</p>
      ) : (
        <div className="gw-cub__notes-body">
          {questions.length > 0 && (
            <section aria-label="Preguntas abiertas">
              <h3>Preguntas abiertas ({questions.length})</h3>
              <ul className="gw-cub__bullets">
                {questions.map((text, index) => (
                  <li key={`q-${index}`} className="gw-wrap">{text}</li>
                ))}
              </ul>
            </section>
          )}
          {checks.length > 0 && (
            <section aria-label="Controles del agente">
              <h3>Controles ({checks.length})</h3>
              <ul className="gw-cub__bullets">
                {checks.map((text, index) => (
                  <li key={`c-${index}`} className="gw-wrap">{text}</li>
                ))}
              </ul>
            </section>
          )}
          {qualityNotes.length > 0 && (
            <section aria-label="Control de calidad">
              <h3>Control de calidad ({qualityNotes.length})</h3>
              <ul className="gw-cub__bullets">
                {qualityNotes.map((check, index) => (
                  <li key={`k-${index}`} className="gw-wrap">
                    <strong>{check.rule}</strong> · {check.message}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {limitations.length > 0 && (
            <section aria-label="Limitaciones">
              <h3>Limitaciones ({limitations.length})</h3>
              <ul className="gw-cub__bullets">
                {limitations.map((entry, index) => (
                  <li key={`l-${index}`} className="gw-wrap">
                    {entry.source && <strong title={entry.source}>{entry.source.split('/').pop()} · </strong>}
                    {entry.text}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </details>
  );
}
