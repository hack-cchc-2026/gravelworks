import { Bot, RotateCcw, Send } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import type { CopilotoEvidenceLink, CopilotoProposal, CopilotoTurn, CopilotoVia, ProposalKind, ProposalStatus } from '../api/copiloto';
import type { RevisionStatus } from '../api/cubicacion';
import { paths } from '../app/paths';
import { ACTION_LABEL, formatAmount, unitLabel } from './format';
import { useConfirmProposal, useCopilotoHistory, useDismissProposal, useResetCopiloto, useSendCopiloto } from './copilotoQueries';

const KIND_LABEL: Record<ProposalKind, string> = { feedback: 'Corrección', refine: 'Revisión nueva', edit: 'Edición a mano' };
const STATUS_LABEL: Record<Exclude<ProposalStatus, 'pending'>, string> = { confirmed: 'Confirmada', dismissed: 'Descartada', expired: 'Ya no aplica' };
const STATUS_TONE: Record<Exclude<ProposalStatus, 'pending'>, string> = { confirmed: 'gw-badge--success', dismissed: 'gw-badge--outline', expired: 'gw-badge--outline' };

/** Questions to start with, before the first answer brings its own. */
const STARTERS = ['¿Cómo va la revisión?', '¿Qué falta por confirmar?'];

/**
 * The link of one evidence, only from what the server sent: on a draft it opens the editor of planos on that draft;
 * on a completed revision, the sheet itself (the editor of a draft would refuse a closed revision).
 */
function evidenceHref(projectId: string, revisionId: string, status: RevisionStatus, link: CopilotoEvidenceLink): string | null {
  if (!link.page_id || !SAFE_ID.test(link.page_id)) return null;
  const page = encodeURIComponent(link.page_id);
  return status === 'draft' ? paths.pageEdicion(projectId, page, revisionId) : paths.page(projectId, page);
}

/** A page id the panel accepts in a route; anything else is shown as a citation, not a link. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** What «Confirmar» really sends, read from the payload (the summary of the server is only a title). */
function ProposalPayload({ proposal }: { proposal: CopilotoProposal }) {
  const rows: [string, string][] = [];
  if (proposal.kind === 'feedback' && proposal.feedback) {
    const fb = proposal.feedback;
    rows.push([fb.target.type === 'item' ? 'Partida' : 'Objetivo', fb.target.type === 'item' ? fb.target.id : `${fb.target.type} ${fb.target.id}`]);
    rows.push(['Acción', ACTION_LABEL[fb.action]]);
    if (fb.action === 'edit_quantity') rows.push(['Cantidad corregida', `${formatAmount(fb.corrected_quantity)} ${unitLabel(fb.corrected_unit)}`]);
    if (fb.action === 'edit_scope') rows.push(['Alcance corregido', fb.corrected_scope]);
  } else if (proposal.kind === 'refine' && proposal.refine) {
    const count = proposal.refine.feedback_ids.length;
    rows.push(['Revisión nueva', count === 1 ? 'Incluye 1 corrección' : `Incluye ${count} correcciones`]);
  } else if (proposal.kind === 'edit') {
    rows.push(['Acción', 'Crear revisión editable']);
  }
  if (rows.length === 0) return <p className="gw-field-error">La propuesta llegó incompleta y no se puede confirmar.</p>;
  return (
    <dl className="gw-cub-copiloto__payload" aria-label="Lo que se guarda">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd className="gw-wrap gw-cub-copiloto__text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A proposal whose payload is missing cannot be confirmed. */
const isComplete = (proposal: CopilotoProposal) =>
  proposal.kind === 'edit' || (proposal.kind === 'feedback' && proposal.feedback !== null) || (proposal.kind === 'refine' && proposal.refine !== null);

/** Longest rationale shown before «Ver todo». */
export const RATIONALE_PREVIEW = 500;

/** The rationale is saved under the person's name: all of it can be read, the long ones after «Ver todo». */
function Rationale({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > RATIONALE_PREVIEW;
  return (
    <div className="gw-cub-copiloto__rationale">
      <p className="gw-wrap gw-cub-copiloto__text gw-muted">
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

function ProposalCard({
  proposal,
  busy,
  problem,
  onConfirm,
  onDismiss,
}: {
  proposal: CopilotoProposal;
  busy: boolean;
  problem: string | null;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const pending = proposal.status === 'pending';
  const rationale = proposal.feedback?.rationale.trim();
  return (
    <article
      className={pending ? 'gw-card gw-card--pad gw-cub-copiloto__proposal' : 'gw-card gw-card--pad gw-cub-copiloto__proposal is-closed'}
      aria-label={`Propuesta: ${KIND_LABEL[proposal.kind]}`}
      aria-disabled={proposal.status === 'expired' || undefined}
    >
      <div className="gw-cub__head">
        <span className="gw-badge gw-badge--info">{KIND_LABEL[proposal.kind]}</span>
        {proposal.status !== 'pending' && <span className={`gw-badge ${STATUS_TONE[proposal.status]}`}>{STATUS_LABEL[proposal.status]}</span>}
      </div>
      <p className="gw-wrap gw-cub-copiloto__text gw-cub-copiloto__summary">{proposal.summary}</p>
      <ProposalPayload proposal={proposal} />
      {rationale && <Rationale text={rationale} />}
      {pending && (
        <div className="gw-cub-copiloto__actions">
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" disabled={busy || !isComplete(proposal)} aria-busy={busy} onClick={onConfirm}>
            Confirmar
          </button>
          <button type="button" className="gw-btn gw-btn--sm" disabled={busy} onClick={onDismiss}>
            Descartar
          </button>
        </div>
      )}
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
    </article>
  );
}

function Turn({
  turn,
  projectId,
  revisionId,
  status,
  last,
  thinking,
  onAfinar,
  renderProposal,
}: {
  turn: CopilotoTurn;
  projectId: string;
  revisionId: string;
  status: RevisionStatus;
  last: boolean;
  thinking: boolean;
  onAfinar: (text: string) => void;
  renderProposal: (proposal: CopilotoProposal) => ReactNode;
}) {
  // On a draft the copiloto only reads and proposes feedback: refine and edit are for completed revisions.
  const proposals = status === 'draft' ? turn.proposals.filter((proposal) => proposal.kind === 'feedback') : turn.proposals;
  return (
    <li className="gw-cub-copiloto__turn">
      <p className="gw-cub-copiloto__user gw-wrap gw-cub-copiloto__text">
        <span className="gw-sr-only">Tú: </span>
        {turn.user_text}
      </p>
      <div className="gw-cub-copiloto__answer">
        <span className="gw-sr-only">Copiloto: </span>
        {turn.status === 'capped' && <span className="gw-badge gw-badge--warning">Sin IA: se alcanzó el límite de uso del copiloto</span>}
        {turn.status === 'failed' && <span className="gw-badge gw-badge--danger">No pudo responder</span>}
        {/* The text of the model is plain text: no markdown, links or images. */}
        <p className="gw-wrap gw-cub-copiloto__text">{turn.text}</p>
        {turn.evidence_links.length > 0 && (
          <ul className="gw-cub-copiloto__links" aria-label="Evidencia citada">
            {turn.evidence_links.map((link) => {
              const href = evidenceHref(projectId, revisionId, status, link);
              return (
                <li key={link.evidence_id}>
                  {href ? (
                    <Link className="gw-btn gw-btn--text gw-btn--sm" to={href}>
                      Abrir hoja: {link.label}
                    </Link>
                  ) : (
                    <span className="gw-muted gw-wrap">{link.label}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {proposals.map((proposal) => (
          <div key={proposal.proposal_id}>{renderProposal(proposal)}</div>
        ))}
        {last && turn.afinar && turn.afinar.opciones.length > 0 && (
          <div className="gw-cub-copiloto__afinar" role="group" aria-label={turn.afinar.tema}>
            <span className="gw-muted gw-wrap">{turn.afinar.tema}</span>
            <div className="gw-cub-copiloto__actions">
              {turn.afinar.opciones.map((option) => (
                <button key={option} type="button" className="gw-btn gw-btn--sm" disabled={thinking} onClick={() => onAfinar(option)}>
                  {option}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Copiloto of the revision (reference spec 012): explains it, asks for what is missing and turns instructions into
 * proposals the person confirms. It never writes: «Confirmar» calls the routes of contract 03 from the browser.
 */
export function CopilotoPanel({ projectId, revisionId, status }: { projectId: string; revisionId: string; status: RevisionStatus }) {
  const history = useCopilotoHistory(projectId, revisionId);
  const send = useSendCopiloto(projectId, revisionId);
  const confirm = useConfirmProposal(projectId, revisionId);
  const dismiss = useDismissProposal(projectId, revisionId);
  const reset = useResetCopiloto(projectId, revisionId);
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const inputId = useId();
  const thinking = send.isPending;
  const turns = history.data?.turns ?? [];
  const log = useRef<HTMLOListElement>(null);

  // A new turn, or the wait for one, scrolls the conversation to its end.
  useEffect(() => {
    const element = log.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [turns.length, thinking]);

  function submit(content: string, via: CopilotoVia) {
    const text = content.trim();
    if (!text || thinking) return;
    send.mutate(
      { content: text, via },
      {
        onSuccess: () => {
          if (via === 'texto') setDraft('');
        },
      },
    );
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit(draft, 'texto');
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit(draft, 'texto');
    }
  }

  function confirmProposal(proposal: CopilotoProposal) {
    confirm.mutate(proposal, {
      onSuccess: (result) => {
        if (result.kind === 'revision') navigate(paths.cubicacionRevision(projectId, result.id));
      },
    });
  }

  const busyWith = (proposal: CopilotoProposal) =>
    (confirm.isPending && confirm.variables?.proposal_id === proposal.proposal_id) || (dismiss.isPending && dismiss.variables === proposal.proposal_id);
  const problemOf = (proposal: CopilotoProposal) => {
    if (confirm.error && confirm.variables?.proposal_id === proposal.proposal_id) return errorMessage(confirm.error);
    if (dismiss.error && dismiss.variables === proposal.proposal_id) return errorMessage(dismiss.error);
    return null;
  };

  return (
    <section className="gw-card gw-card--pad gw-cub-copiloto" aria-label="Copiloto">
      <div className="gw-cub__head">
        <h2 className="gw-cub-copiloto__title">
          <Bot aria-hidden="true" /> Copiloto
        </h2>
        {turns.length > 0 && (
          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" disabled={thinking || reset.isPending} onClick={() => reset.mutate()}>
            <RotateCcw aria-hidden="true" /> Nueva conversación
          </button>
        )}
      </div>
      <p className="gw-muted gw-wrap">Explica esta revisión, pregunta lo que falta y prepara correcciones. No escribe nada sin que lo confirmes.</p>
      {status === 'draft' && (
        <p className="gw-alert gw-alert--info gw-wrap" role="note">
          Las cifras son de la revisión madre; lo que edites en planos se ve al cerrar.
        </p>
      )}

      {history.isPending ? (
        <span className="gw-skeleton gw-skeleton--text" aria-label="Cargando la conversación" />
      ) : history.error ? (
        <p className="gw-field-error" role="alert">
          {errorMessage(history.error)}
        </p>
      ) : turns.length === 0 && !thinking ? (
        <div className="gw-cub-copiloto__actions" role="group" aria-label="Para empezar">
          {STARTERS.map((starter) => (
            <button key={starter} type="button" className="gw-btn gw-btn--sm" onClick={() => submit(starter, 'texto')}>
              {starter}
            </button>
          ))}
        </div>
      ) : null}

      {(turns.length > 0 || thinking) && (
        <ol ref={log} className="gw-cub-copiloto__log" aria-label="Conversación con el copiloto" aria-live="polite">
          {turns.map((turn, index) => (
            <Turn
              key={turn.message_id}
              turn={turn}
              projectId={projectId}
              revisionId={revisionId}
              status={status}
              last={index === turns.length - 1 && !thinking}
              thinking={thinking}
              onAfinar={(option) => submit(option, 'afinar')}
              renderProposal={(proposal) => (
                <ProposalCard
                  proposal={proposal}
                  busy={busyWith(proposal)}
                  problem={problemOf(proposal)}
                  onConfirm={() => confirmProposal(proposal)}
                  onDismiss={() => dismiss.mutate(proposal.proposal_id)}
                />
              )}
            />
          ))}
          {thinking && send.variables && (
            <li className="gw-cub-copiloto__turn">
              <p className="gw-cub-copiloto__user gw-wrap gw-cub-copiloto__text">{send.variables.content}</p>
              <p className="gw-cub-copiloto__answer gw-muted" role="status">
                <span className="gw-spinner" aria-hidden="true" /> Pensando
              </p>
            </li>
          )}
        </ol>
      )}

      {confirm.error && !turns.some((turn) => turn.proposals.some((candidate) => candidate.proposal_id === confirm.variables?.proposal_id)) && (
        // The proposal left the conversation when it was read again (another conversation, or it was replaced).
        <p className="gw-field-error" role="alert">
          {errorMessage(confirm.error)}
        </p>
      )}
      {send.error && (
        <p className="gw-field-error" role="alert">
          {errorMessage(send.error)}
        </p>
      )}
      {reset.error && (
        <p className="gw-field-error" role="alert">
          {errorMessage(reset.error)}
        </p>
      )}

      <form className="gw-cub-copiloto__form" onSubmit={onSubmit}>
        <label className="gw-sr-only" htmlFor={inputId}>
          Mensaje al copiloto
        </label>
        <textarea
          id={inputId}
          className="gw-textarea"
          rows={2}
          maxLength={2000}
          placeholder="Ej.: ¿de dónde sale el 1.2? · el 1.2 son 166 ml"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="submit" className="gw-btn gw-btn--primary" disabled={thinking || draft.trim() === ''} aria-busy={thinking}>
          {thinking ? (
            'Pensando'
          ) : (
            <>
              <Send aria-hidden="true" /> Enviar
            </>
          )}
        </button>
      </form>
    </section>
  );
}
