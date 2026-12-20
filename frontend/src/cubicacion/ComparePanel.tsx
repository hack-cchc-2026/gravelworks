import { Link } from 'react-router-dom';
import type { CubicacionItem, CubicacionRevisionDocument, ReviewFeedback } from '../api/cubicacion';
import { paths } from '../app/paths';
import { compareRevisions, isEmptyDiff, type ItemField } from './compare';
import { formatItemQuantity, ITEM_STATUS_LABEL, itemCode, OUTCOME_LABEL, OUTCOME_TONE, feedbackSummary } from './format';

const FIELD_LABEL: Record<ItemField, string> = {
  quantity: 'cantidad',
  unit: 'unidad',
  status: 'status',
  scope: 'alcance',
  description: 'descripción',
  formula: 'fórmula',
  sources: 'fuentes',
};

const label = (item: CubicacionItem) => `${itemCode(item)} · ${item.description}`;

/**
 * HU-21: the child next to its parent, matched by the id of each partida: what was added, removed and changed, and
 * what became of each correction the child was asked to incorporate. The parent stays in the history.
 */
export function ComparePanel({
  projectId,
  parentId,
  parentNumber,
  parent,
  child,
  feedback,
}: {
  projectId: string;
  parentId: string;
  parentNumber: number;
  parent: CubicacionRevisionDocument;
  child: CubicacionRevisionDocument;
  /** The feedback saved on the parent, to name each outcome. */
  feedback: readonly ReviewFeedback[];
}) {
  const diff = compareRevisions(parent.items, child.items, { parent: parent.evidence, child: child.evidence });
  const byId = new Map(feedback.map((fb) => [fb.id, fb]));
  const sourceName = (id: string) => child.sources.find((source) => source.source_id === id)?.path ?? parent.sources.find((source) => source.source_id === id)?.path ?? id;
  // Why a partida changed: the corrections aimed at it that the child incorporated (contract 03 `feedback_outcomes`).
  const reasonsOf = (id: string) =>
    child.feedback_outcomes
      .filter((outcome) => outcome.item_id === id || (byId.get(outcome.feedback_id)?.target.type === 'item' && byId.get(outcome.feedback_id)?.target.id === id))
      .map((outcome) => byId.get(outcome.feedback_id))
      .filter((fb): fb is ReviewFeedback => fb !== undefined);
  return (
    <section className="gw-card gw-card--pad gw-cub__compare" aria-label="Comparación con la revisión madre">
      <div className="gw-cub__head">
        <h2>Cambios respecto de la revisión {parentNumber}</h2>
        <Link className="gw-btn gw-btn--text gw-btn--sm" to={paths.cubicacionRevision(projectId, parentId)}>
          Ver la revisión {parentNumber}
        </Link>
      </div>
      {child.feedback_outcomes.length > 0 && (
        <section className="gw-cub__block">
          <h3>Correcciones</h3>
          <ul className="gw-cub__changes" aria-label="Resultado de las correcciones">
            {child.feedback_outcomes.map((outcome) => {
              const fb = byId.get(outcome.feedback_id);
              return (
                <li key={outcome.feedback_id}>
                  <span className={`gw-badge ${OUTCOME_TONE[outcome.status]}`}>{OUTCOME_LABEL[outcome.status]}</span>
                  <span className="gw-wrap">
                    {outcome.item_id && <strong>{outcome.item_id} </strong>}
                    {fb ? feedbackSummary(fb) : 'Corrección'}
                  </span>
                  <span className="gw-muted gw-wrap">{outcome.reason}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {isEmptyDiff(diff) ? (
        <p className="gw-muted">Las partidas no cambiaron.</p>
      ) : (
        <>
          {diff.changed.length > 0 && (
            <section className="gw-cub__block">
              <h3>Cambiadas ({diff.changed.length})</h3>
              <ul className="gw-cub__changes" aria-label="Partidas cambiadas">
                {diff.changed.map((change) => (
                  <li key={change.id}>
                    <span className="gw-wrap">{label(change.after)}</span>
                    <span className="gw-num">
                      {formatItemQuantity(change.before)} → {formatItemQuantity(change.after)}
                    </span>
                    <span className="gw-muted">
                      {change.before.status !== change.after.status
                        ? `${ITEM_STATUS_LABEL[change.before.status]} → ${ITEM_STATUS_LABEL[change.after.status]}`
                        : `Sigue ${ITEM_STATUS_LABEL[change.after.status].toLowerCase()}`}
                      {' · cambia '}
                      {change.fields.map((field) => FIELD_LABEL[field]).join(', ')}
                    </span>
                    {change.fields.includes('formula') && (
                      <span className="gw-muted gw-wrap">
                        Fórmula: <code className="gw-cub__formula">{change.before.formula ?? '—'}</code> → <code className="gw-cub__formula">{change.after.formula ?? '—'}</code>
                      </span>
                    )}
                    {change.sources && change.fields.includes('sources') && (
                      <span className="gw-muted gw-wrap">
                        Fuentes: {change.sources.before.map(sourceName).join(', ') || 'ninguna'} → {change.sources.after.map(sourceName).join(', ') || 'ninguna'}
                      </span>
                    )}
                    {reasonsOf(change.id).map((fb) => (
                      <span key={fb.id} className="gw-wrap">
                        Motivo: {feedbackSummary(fb)}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {diff.added.length > 0 && (
            <section className="gw-cub__block">
              <h3>Agregadas ({diff.added.length})</h3>
              <ul className="gw-cub__changes" aria-label="Partidas agregadas">
                {diff.added.map((item) => (
                  <li key={item.id}>
                    <span className="gw-wrap">{label(item)}</span>
                    <span className="gw-num">{formatItemQuantity(item)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {diff.removed.length > 0 && (
            <section className="gw-cub__block">
              <h3>Quitadas ({diff.removed.length})</h3>
              <ul className="gw-cub__changes" aria-label="Partidas quitadas">
                {diff.removed.map((item) => (
                  <li key={item.id}>
                    <span className="gw-wrap">{label(item)}</span>
                    <span className="gw-num">{formatItemQuantity(item)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
