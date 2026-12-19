import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { measuredRef, type CubicacionItem, type CubicacionRevisionDocument, type Evidence, type ReviewFeedback } from '../api/cubicacion';
import { FeedbackForm } from './FeedbackForm';
import { paths } from '../app/paths';
import { EVIDENCE_KIND_LABEL, evidenceHref, feedbackSummary, formatAmount, formatItemQuantity, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, itemCode, unitLabel } from './format';

/** By hand, on a draft, only the quantity or the scope change (contract 03 §3). */
const DRAFT_ACTIONS = ['edit_quantity', 'edit_scope'] as const;

function EvidenceRow({ projectId, evidence, sourceName, draftId }: { projectId: string; evidence: Evidence; sourceName: string | null; draftId?: string }) {
  const href = draftId && evidence.page_id ? paths.pageEdicion(projectId, evidence.page_id, draftId) : evidenceHref(projectId, evidence);
  return (
    <li className="gw-cub__evidence">
      <div className="gw-cub__evidence-head">
        <span className="gw-badge">{EVIDENCE_KIND_LABEL[evidence.kind]}</span>
        {sourceName && <span className="gw-muted gw-wrap">{sourceName}</span>}
      </div>
      {href ? (
        <Link className="gw-btn gw-btn--text gw-btn--sm" to={href}>
          Abrir hoja: {evidence.locator}
        </Link>
      ) : (
        <blockquote className="gw-cub__quote gw-wrap">{evidence.locator}</blockquote>
      )}
      {evidence.description !== evidence.locator && <p className="gw-wrap">{evidence.description}</p>}
      {evidence.value !== undefined && evidence.value !== null && (
        <p className="gw-num">
          {typeof evidence.value === 'number' ? formatAmount(evidence.value) : evidence.value} {evidence.unit ? unitLabel(evidence.unit) : ''}
        </p>
      )}
    </li>
  );
}

function TextList({ title, items, empty }: { title: string; items: readonly string[] | undefined; empty: string }) {
  return (
    <section className="gw-cub__block">
      <h3>{title}</h3>
      {items && items.length > 0 ? (
        <ul className="gw-cub__bullets">
          {items.map((text, index) => (
            <li key={index} className="gw-wrap">
              {text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="gw-muted">{empty}</p>
      )}
    </section>
  );
}

/**
 * What the panel lets the estimator do: say something for a child revision of the agent (HU-21), correct a draft
 * edition by hand (HU-22: quantity or scope of a partida that is not measured; a measured one changes in the plan),
 * or only read.
 */
export type ItemPanelMode = { kind: 'review' } | { kind: 'draft'; editorHref: string | null } | { kind: 'read' };

/** HU-20: where the quantity of one partida comes from, and (HU-21, HU-22) what the estimator says about it. */
export function ItemPanel({
  projectId,
  revisionId,
  doc,
  item,
  feedback,
  mode,
  onClose,
}: {
  projectId: string;
  revisionId: string;
  doc: CubicacionRevisionDocument;
  item: CubicacionItem;
  feedback: readonly ReviewFeedback[];
  mode: ItemPanelMode;
  onClose: () => void;
}) {
  const evidence = item.evidence_ids.map((id) => doc.evidence.find((candidate) => candidate.id === id)).filter((found): found is Evidence => found !== undefined);
  const sourceName = (sourceId: string | null) => (sourceId === null ? null : (doc.sources.find((source) => source.source_id === sourceId)?.path ?? sourceId));
  const measuredPage = evidence.find((entry) => entry.kind === 'direct_measurement' && entry.takeoff_ref && entry.page_id)?.page_id;
  const draftEditorHref = mode.kind === 'draft' ? measuredPage ? paths.pageEdicion(projectId, measuredPage, revisionId) : mode.editorHref : null;
  const mine = feedback.filter((fb) => fb.target.type === 'item' && fb.target.id === item.id);
  return (
    <section className="gw-panel gw-cub__panel" aria-label={`Partida ${itemCode(item)}`}>
      <header className="gw-panel__head">
        <h2 className="gw-panel__title gw-wrap">
          {itemCode(item)} · {item.description}
        </h2>
        <button type="button" className="gw-icon-btn" aria-label="Cerrar la partida" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="gw-panel__body gw-cub__panel-body">
        <div className="gw-cub__figure">
          <span className="gw-chip">
            <span className="gw-chip__value">{formatItemQuantity(item)}</span>
          </span>
          <span className={`gw-badge ${ITEM_STATUS_TONE[item.status]}`}>{ITEM_STATUS_LABEL[item.status]}</span>
        </div>
        {item.scope && <p className="gw-wrap">{item.scope}</p>}
        <section className="gw-cub__block">
          <h3>Fórmula</h3>
          {item.formula ? <code className="gw-cub__formula">{item.formula}</code> : <p className="gw-muted">Sin fórmula.</p>}
          {item.formula_inputs && item.formula_inputs.length > 0 && (
            <ul className="gw-cub__bullets">
              {item.formula_inputs.map((input) => (
                <li key={input.name}>
                  {input.name}: <span className="gw-num">{formatAmount(input.value)}</span> {unitLabel(input.unit)}
                </li>
              ))}
            </ul>
          )}
        </section>
        <TextList title="Supuestos" items={item.assumptions} empty="Sin supuestos." />
        <TextList title="Información faltante" items={item.missing_information} empty="No falta información." />
        <section className="gw-cub__block">
          <h3>Evidencia</h3>
          {evidence.length === 0 ? (
            <p className="gw-muted">Sin evidencia.</p>
          ) : (
            <ul className="gw-cub__evidence-list" aria-label="Evidencia">
              {evidence.map((entry) => (
                <EvidenceRow key={entry.id} projectId={projectId} evidence={entry} sourceName={sourceName(entry.source_id)} draftId={mode.kind === 'draft' ? revisionId : undefined} />
              ))}
            </ul>
          )}
        </section>
        {mine.length > 0 && (
          <section className="gw-cub__block">
            <h3>Tus correcciones</h3>
            <ul className="gw-cub__bullets" aria-label="Correcciones de la partida">
              {mine.map((fb) => (
                <li key={fb.id} className="gw-wrap">
                  {feedbackSummary(fb)}
                </li>
              ))}
            </ul>
          </section>
        )}
        {mode.kind === 'review' && <FeedbackForm key={item.id} projectId={projectId} revisionId={revisionId} item={item} />}
        {mode.kind === 'draft' &&
          (measuredRef(doc, item) ? (
            <section className="gw-cub__block">
              <h3>Corregir</h3>
              <p className="gw-muted gw-wrap">Esta partida se mide en el plano: corrige sus formas en el editor y se recalcula al cerrar la revisión.</p>
              {draftEditorHref && (
                <Link className="gw-btn gw-btn--sm" to={draftEditorHref}>
                  Abrir el editor de planos
                </Link>
              )}
            </section>
          ) : (
            <FeedbackForm key={item.id} projectId={projectId} revisionId={revisionId} item={item} actions={DRAFT_ACTIONS} savedText="Corrección guardada. Se aplica al cerrar la revisión." />
          ))}
      </div>
    </section>
  );
}
