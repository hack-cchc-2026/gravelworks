import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { measuredRef, type CubicacionItem, type CubicacionItemStatus, type CubicacionRevisionDocument, type Evidence, type FormulaInput, type ReviewFeedback } from '../api/cubicacion';
import type { ItemOut, PublicationOut } from '../api/estudio';
import { DecisionPanel } from './DecisionPanel';
import { FeedbackForm } from './FeedbackForm';
import { VariableFeedback } from './VariableFeedback';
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

/** One line under the figure when the quantity is not verified: what the person should keep in mind. */
const TENTATIVE_HINT: Partial<Record<CubicacionItemStatus, string>> = {
  estimated: 'Cantidad estimada: depende de los supuestos de abajo.',
  partial: 'Cantidad parcial: cubre solo parte del alcance.',
  pending: 'Sin cantidad: falta información para cubicarla.',
};

/** The variables of the formula, each with its value, unit and where it comes from; in review, each can be corrected. */
function FormulaInputs({
  projectId,
  revisionId,
  item,
  inputs,
  evidenceOf,
  sourceName,
  canCorrect,
}: {
  projectId: string;
  revisionId: string;
  item: CubicacionItem;
  inputs: readonly FormulaInput[];
  evidenceOf: (id: string) => Evidence | undefined;
  sourceName: (sourceId: string | null) => string | null;
  canCorrect: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <ul className="gw-cub__evidence-list" aria-label="Variables de la fórmula">
      {inputs.map((input) => {
        const sources = (input.evidence_ids ?? []).map(evidenceOf).filter((found): found is Evidence => found !== undefined);
        return (
          <li key={input.name} className="gw-cub__evidence">
            <div className="gw-cub__evidence-head">
              <code className="gw-cub__formula">{input.name}</code>
              <span className="gw-num">
                {formatAmount(input.value)} {unitLabel(input.unit)}
              </span>
            </div>
            {sources.length === 0 ? (
              <p className="gw-muted">Sin fuente.</p>
            ) : (
              sources.map((evidence) => {
                const href = evidenceHref(projectId, evidence);
                const where = [sourceName(evidence.source_id), evidence.locator].filter(Boolean).join(' · ');
                return href ? (
                  <Link key={evidence.id} className="gw-btn gw-btn--text gw-btn--sm" to={href}>
                    Fuente: {where}
                  </Link>
                ) : (
                  <p key={evidence.id} className="gw-muted gw-wrap">
                    Fuente: {where}
                  </p>
                );
              })
            )}
            {canCorrect &&
              (editing === input.name ? (
                <VariableFeedback
                  projectId={projectId}
                  revisionId={revisionId}
                  item={item}
                  input={input}
                  onDone={() => {
                    setSaved(input.name);
                    setEditing(null);
                  }}
                />
              ) : (
                <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Corregir ${input.name}`} onClick={() => setEditing(input.name)}>
                  Corregir
                </button>
              ))}
            {saved === input.name && editing !== input.name && (
              <p className="gw-muted" role="status">
                Corrección guardada. Pide una revisión nueva para incorporarla.
              </p>
            )}
          </li>
        );
      })}
    </ul>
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
  study,
  publication,
}: {
  projectId: string;
  revisionId: string;
  doc: CubicacionRevisionDocument;
  item: CubicacionItem;
  feedback: readonly ReviewFeedback[];
  mode: ItemPanelMode;
  onClose: () => void;
  /** The same partida in the study (contract 04): `undefined` hides the decisions, `null` says it is not in the item list. */
  study?: ItemOut | null;
  publication?: PublicationOut | null;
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
        {TENTATIVE_HINT[item.status] && <p className="gw-muted gw-wrap gw-cub__tentative-hint">{TENTATIVE_HINT[item.status]}</p>}
        {item.scope && (
          <section className="gw-cub__block">
            <h3>Alcance</h3>
            <p className="gw-wrap">{item.scope}</p>
          </section>
        )}
        <section className="gw-cub__block">
          <h3>Fórmula</h3>
          {item.formula ? <code className="gw-cub__formula">{item.formula}</code> : <p className="gw-muted">Sin fórmula.</p>}
          {item.formula_inputs && item.formula_inputs.length > 0 && (
            <FormulaInputs
              projectId={projectId}
              revisionId={revisionId}
              item={item}
              inputs={item.formula_inputs}
              evidenceOf={(id) => doc.evidence.find((candidate) => candidate.id === id)}
              sourceName={sourceName}
              canCorrect={mode.kind === 'review'}
            />
          )}
        </section>
        <TextList title="Supuestos" items={item.assumptions} empty="Sin supuestos." />
        <TextList title="Información faltante" items={item.missing_information} empty="No falta información." />
        <TextList title="Dependencias" items={item.dependencies} empty="Sin dependencias." />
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
        {study !== undefined && <DecisionPanel key={`decision-${item.id}`} projectId={projectId} study={study} publication={publication} />}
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
