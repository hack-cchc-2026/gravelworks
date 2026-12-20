import { ArrowRight, Calculator, CheckCheck, CircleCheck, ClipboardCheck, FilePen, GitBranch, Lock, MessageSquareText, PackageCheck, Ruler, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ProjectProposal, ProjectProposalKind, ProposalChange } from '../api/copilotoProyecto';
import type { ReviewFeedback } from '../api/cubicacion';
import { formatMoney } from '../propuesta/format';
import { isComplete, KIND_LABEL, NO_VALUE, payloadRows, RATIONALE_PREVIEW } from './format';

const KIND_ICON: Record<ProjectProposalKind, LucideIcon> = {
  feedback: MessageSquareText,
  refine: GitBranch,
  edit: FilePen,
  estudio_adoptar: PackageCheck,
  estudio_cantidad: Ruler,
  estudio_decision: ClipboardCheck,
  presupuesto_actualizar: Calculator,
  oferta_congelar: Lock,
};

const STATUS_LABEL = { confirmed: 'Confirmada', dismissed: 'Descartada', expired: 'Ya no aplica' } as const;
const STATUS_TONE = { confirmed: 'gw-badge--success', dismissed: 'gw-badge--outline', expired: 'gw-badge--outline' } as const;

/** The rationale is saved under the person's name: all of it can be read, the long ones after «Ver todo». */
function Rationale({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > RATIONALE_PREVIEW;
  return (
    <div className="gw-copiloto-card__rationale">
      <p className="gw-copiloto__plain gw-muted">
        <strong>Motivo que se guarda a tu nombre:</strong> {long && !open ? text.slice(0, RATIONALE_PREVIEW) : text}
      </p>
      {long && (
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Ver menos' : 'Ver todo'}
        </button>
      )}
    </div>
  );
}

/** From → to, as the server formatted it. The «Total» line is the last and stands out. */
function ChangesTable({ changes }: { changes: readonly ProposalChange[] }) {
  return (
    <table className="gw-copiloto-card__changes" aria-label="Lo que cambia">
      <thead className="gw-sr-only">
        <tr>
          <th scope="col">Dato</th>
          <th scope="col">Antes y después</th>
        </tr>
      </thead>
      <tbody>
        {changes.map((change, index) => (
          <tr key={`${change.label}-${index}`} className={change.label === 'Total' ? 'is-total' : undefined}>
            <th scope="row" className="gw-copiloto__plain">
              {change.label}
            </th>
            <td>
              <span className="gw-copiloto__plain gw-copiloto-card__before">{change.before ?? NO_VALUE}</span>
              <ArrowRight className="gw-copiloto-card__arrow" aria-label="pasa a" />
              <span className="gw-copiloto__plain gw-copiloto-card__after">{change.after ?? NO_VALUE}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PayloadList({ rows }: { rows: readonly ProposalChange[] }) {
  return (
    <dl className="gw-copiloto-card__payload" aria-label="Lo que se guarda">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd className="gw-copiloto__plain">{row.after ?? NO_VALUE}</dd>
        </div>
      ))}
    </dl>
  );
}

export type ProposalCardProps = {
  proposal: ProjectProposal;
  busy: boolean;
  problem: string | null;
  /**
   * The name the person declared last in this browser: it is saved as the reviewer, it is not a signature nor an
   * authentication. Empty asks for it in the card.
   */
  reviewer: string;
  /** The corrections of the open revision: a refine lists the ones it includes. */
  feedback?: readonly ReviewFeedback[];
  onConfirm: (reviewer: string) => void;
  onDismiss: () => void;
};

/** Kinds whose effect is hard to take back: the name is asked again even when one is saved. */
const ASK_NAME_EVERY_TIME: ReadonlySet<ProjectProposalKind> = new Set(['oferta_congelar']);

/**
 * One proposal of the copiloto: what it acts on, what changes (from → to) and its two actions. Everything shown is
 * what is sent: the payload for the cubicación kinds (a refine with each correction, scope, documents and sources),
 * `changes` and `budget_preview` for the study and the budget.
 */
export function ProposalCard({ proposal, busy, problem, reviewer, feedback = [], onConfirm, onDismiss }: ProposalCardProps) {
  const pending = proposal.status === 'pending';
  const server = proposal.confirm_via === 'server';
  const [name, setName] = useState(reviewer);
  const [editingName, setEditingName] = useState(reviewer === '');
  const [nameProblem, setNameProblem] = useState(false);
  // Freezing an offer takes two steps: check the name, then confirm with it.
  const askEveryTime = server && ASK_NAME_EVERY_TIME.has(proposal.kind);
  const [nameChecked, setNameChecked] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const Icon = KIND_ICON[proposal.kind];
  const rows = proposal.changes.length > 0 ? null : payloadRows(proposal, feedback);
  const preview = proposal.budget_preview;
  // With a preview, the total is shown once, from it.
  const changes = preview ? proposal.changes.filter((change) => change.label !== 'Total') : proposal.changes;
  const rationale = proposal.feedback?.rationale.trim();
  const complete = isComplete(proposal);

  function confirm() {
    if (server && name.trim() === '') {
      setEditingName(true);
      setNameProblem(true);
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    setNameProblem(false);
    if (askEveryTime && !nameChecked) {
      setEditingName(true);
      setNameChecked(true);
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    onConfirm(name.trim());
  }

  return (
    <article
      className={pending ? 'gw-copiloto-card' : `gw-copiloto-card is-${proposal.status}`}
      aria-label={`Propuesta: ${KIND_LABEL[proposal.kind]}`}
      aria-disabled={proposal.status === 'expired' || undefined}
    >
      <div className="gw-copiloto-card__head">
        <Icon className="gw-copiloto-card__icon" aria-hidden="true" />
        <span className="gw-copiloto-card__kind">{KIND_LABEL[proposal.kind]}</span>
        {proposal.status !== 'pending' && <span className={`gw-badge ${STATUS_TONE[proposal.status]}`}>{STATUS_LABEL[proposal.status]}</span>}
      </div>
      <p className="gw-copiloto-card__title gw-copiloto__plain">{proposal.summary}</p>
      {proposal.target && <p className="gw-copiloto-card__target gw-copiloto__plain">{proposal.target.label}</p>}
      {changes.length > 0 && <ChangesTable changes={changes} />}
      {rows && <PayloadList rows={rows} />}
      {preview && (
        <div className="gw-copiloto-card__total" aria-label="Total del presupuesto">
          <span className="gw-copiloto-card__total-label">Total</span>
          <span className="gw-copiloto-card__total-figures">
            <span className="gw-num gw-copiloto-card__before">{formatMoney(preview.total_before, preview.currency)}</span>
            <ArrowRight className="gw-copiloto-card__arrow" aria-label="pasa a" />
            <strong className="gw-num">{formatMoney(preview.total_after, preview.currency)}</strong>
          </span>
          <span className="gw-copiloto-card__blockers">
            {preview.blockers_after.length === 0
              ? 'Sin bloqueos para cerrar la oferta'
              : `Quedarían ${preview.blockers_after.length} ${preview.blockers_after.length === 1 ? 'bloqueo' : 'bloqueos'} para cerrar la oferta`}
          </span>
        </div>
      )}
      {proposal.kind === 'estudio_decision' && <p className="gw-copiloto-card__note">Aprobar solo se permite en partidas con cantidad.</p>}
      {!complete && <p className="gw-field-error">La propuesta llegó incompleta y no se puede confirmar.</p>}
      {rationale && <Rationale text={rationale} />}

      {pending && server && (
        <div className="gw-copiloto-card__reviewer">
          {editingName ? (
            <>
              <label className="gw-label" htmlFor={nameId}>
                Tu nombre (se guarda como revisor)
              </label>
              <input
                ref={nameRef}
                id={nameId}
                className={nameProblem ? 'gw-input gw-input--sm gw-input--error' : 'gw-input gw-input--sm'}
                value={name}
                maxLength={255}
                autoComplete="name"
                aria-invalid={nameProblem || undefined}
                onChange={(event) => {
                  setName(event.target.value);
                  if (event.target.value.trim()) setNameProblem(false);
                }}
              />
              {nameProblem && <p className="gw-field-error">Escribe tu nombre: se guarda como revisor de la decisión.</p>}
              {askEveryTime && nameChecked && !nameProblem && <p className="gw-hint">Revisa tu nombre y confirma de nuevo para congelar la oferta.</p>}
            </>
          ) : (
            <p className="gw-muted gw-copiloto-card__signed">
              <span>
                Se guarda como revisor: <strong>{name}</strong>
              </span>
              <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setEditingName(true)}>
                Cambiar
              </button>
            </p>
          )}
        </div>
      )}

      {pending && (
        <div className="gw-copiloto-card__actions">
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" disabled={busy || !complete} aria-busy={busy} onClick={confirm}>
            <CheckCheck aria-hidden="true" /> {askEveryTime && nameChecked ? 'Congelar con este nombre' : 'Confirmar'}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost gw-btn--sm" disabled={busy} onClick={onDismiss}>
            Descartar
          </button>
        </div>
      )}
      {proposal.status === 'confirmed' && proposal.confirmed_by && (
        <p className="gw-copiloto-card__done">
          <CircleCheck aria-hidden="true" /> Revisor: {proposal.confirmed_by}
        </p>
      )}
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
    </article>
  );
}
