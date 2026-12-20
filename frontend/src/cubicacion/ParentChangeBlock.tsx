import type { CubicacionItem, ReviewFeedback } from '../api/cubicacion';
import type { ItemField } from './compare';
import { feedbackSummary, formatItemQuantity, ITEM_STATUS_LABEL, OUTCOME_LABEL, OUTCOME_TONE } from './format';
import { useParentChanges } from './parentChanges';

const FIELD_LABEL: Record<ItemField, string> = {
  quantity: 'cantidad',
  unit: 'unidad',
  status: 'estado',
  scope: 'alcance',
  description: 'descripción',
  formula: 'fórmula',
  sources: 'fuentes',
};

/** What this partida changed from the parent revision, and what became of each correction aimed at it. */
export function ParentChangeBlock({ item }: { item: CubicacionItem }) {
  const changes = useParentChanges();
  if (!changes) return null;
  const { parentNumber, changeOf, isAdded, outcomesOf, sourceName } = changes;
  const change = changeOf(item.id);
  const outcomes = outcomesOf(item.id);
  const added = isAdded(item.id);
  if (!change && !added && outcomes.length === 0) {
    return (
      <section className="gw-cub__parent-change" aria-label={`Cambio de la partida respecto de la revisión ${parentNumber}`}>
        <p className="gw-muted">Sin cambios respecto de la revisión {parentNumber}.</p>
      </section>
    );
  }
  return (
    <section className="gw-cub__parent-change" aria-label={`Cambio de la partida respecto de la revisión ${parentNumber}`}>
      <h3>Respecto de la revisión {parentNumber}</h3>
      {added && <p>Partida nueva en esta revisión.</p>}
      {change && (
        <dl className="gw-cub__kv">
          <dt>Cantidad</dt>
          <dd className="gw-num">
            {formatItemQuantity(change.before)} → {formatItemQuantity(change.after)}
          </dd>
          <dt>Estado</dt>
          <dd>
            {change.before.status !== change.after.status
              ? `${ITEM_STATUS_LABEL[change.before.status]} → ${ITEM_STATUS_LABEL[change.after.status]}`
              : `Sigue ${ITEM_STATUS_LABEL[change.after.status].toLowerCase()}`}
          </dd>
          <dt>Cambia</dt>
          <dd>{change.fields.map((field) => FIELD_LABEL[field]).join(', ')}</dd>
          {change.fields.includes('formula') && (
            <>
              <dt>Fórmula</dt>
              <dd>
                <code className="gw-cub__formula">{change.before.formula ?? '—'}</code> → <code className="gw-cub__formula">{change.after.formula ?? '—'}</code>
              </dd>
            </>
          )}
          {change.sources && change.fields.includes('sources') && (
            <>
              <dt>Fuentes</dt>
              <dd>
                {change.sources.before.map(sourceName).join(', ') || 'ninguna'} → {change.sources.after.map(sourceName).join(', ') || 'ninguna'}
              </dd>
            </>
          )}
        </dl>
      )}
      {outcomes.length > 0 && (
        <ul className="gw-cub__outcomes" aria-label="Resultado de las correcciones de esta partida">
          {outcomes.map(({ feedback, status, reason }) => (
            <OutcomeLine key={feedback.id} feedback={feedback} status={status} reason={reason} />
          ))}
        </ul>
      )}
    </section>
  );
}

function OutcomeLine({ feedback, status, reason }: { feedback: ReviewFeedback; status: keyof typeof OUTCOME_LABEL; reason: string }) {
  return (
    <li>
      <span className={`gw-badge ${OUTCOME_TONE[status]}`}>{OUTCOME_LABEL[status]}</span> <span className="gw-wrap">{feedbackSummary(feedback)}</span>
      {reason && <span className="gw-muted gw-wrap"> · {reason}</span>}
    </li>
  );
}
