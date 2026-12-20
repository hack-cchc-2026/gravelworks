import { ArrowUp, MessageSquarePlus, RotateCw, Sparkles, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import type { CopilotoContext, ProjectProposal, ProjectTurn } from '../api/copilotoProyecto';
import type { RevisionStatus } from '../api/cubicacion';
import { useMediaQuery } from '../app/useMediaQuery';
import { paths } from '../app/paths';
import '../assistant/assistant.css';
import { ASSISTANT_BUTTON_ID, ASSISTANT_PANEL_ID, useAssistantStore } from '../assistant/store';
import { usageText } from '../assistant/texts';
import { useViewAgentStore } from '../assistant/viewAgent/registry';
import { useCubicacion, useCubicacionFeedback } from '../cubicacion/queries';
import { savedReviewer, saveReviewer } from '../cubicacion/studyFormat';
import { chipLabel, contextOf, useCopilotoUiStore, type CopilotoRoute } from './context';
import './copiloto.css';
import { plainReply, SAFE_ID } from './format';
import { ProposalCard } from './ProposalCard';
import { useConfirmProposal, useCopilotoHistory, useDismissProposal, useResetCopiloto, useSendCopiloto } from './queries';

const MAX_LENGTH = 4000;
/** Below this width the dock covers the page (assistant.css and AssistantPanel say the same). */
const DOCK_NARROW_QUERY = '(width < 1100px)';
/** Spending is shown only from this share of the cap. */
const USAGE_SHOWN_FROM = 0.6;
const STICK_DISTANCE_PX = 80;

/** What to ask first, by view, when the view registered no questions of its own. */
const STARTERS: Record<CopilotoContext['view'], readonly string[]> = {
  cubicacion: ['¿Cómo va la revisión?', '¿Qué falta por confirmar?'],
  estudio: ['¿Qué falta para presupuestar?', 'Volver a presupuestar con la última revisión'],
  propuesta: ['¿Qué falta para presupuestar?', 'Volver a presupuestar con la última revisión'],
  otro: ['¿Qué falta para presupuestar?'],
};

const VIEW_WORD: Record<CopilotoContext['view'], string> = { cubicacion: 'Cubicación', estudio: 'Estudio', propuesta: 'Propuesta', otro: 'Proyecto' };

/** Where an evidence opens: the draft editor on a draft, the sheet otherwise; nowhere if its page id is not safe. */
function evidenceHref(projectId: string, revisionId: string | null, draft: boolean, pageId: string | null): string | null {
  if (!pageId || !SAFE_ID.test(pageId)) return null;
  const page = encodeURIComponent(pageId);
  return draft && revisionId ? paths.pageEdicion(projectId, page, revisionId) : paths.page(projectId, page);
}

function Turn({
  turn,
  projectId,
  showContext,
  draftRevisionId,
  last,
  thinking,
  onAfinar,
  onLeave,
  renderProposal,
}: {
  turn: ProjectTurn;
  projectId: string;
  /** The view changed since the turn before: say where this one was asked. */
  showContext: boolean;
  /** The revision on screen when it is a draft: its turns link into the draft editor and do not offer refine or edit. */
  draftRevisionId: string | null;
  last: boolean;
  thinking: boolean;
  onAfinar: (text: string) => void;
  onLeave: () => void;
  renderProposal: (proposal: ProjectProposal) => ReactNode;
}) {
  const onDraft = draftRevisionId !== null && turn.context.revision_id === draftRevisionId;
  const proposals = onDraft ? turn.proposals.filter((proposal) => proposal.kind !== 'refine' && proposal.kind !== 'edit') : turn.proposals;
  return (
    <>
      {showContext && <p className="gw-copiloto__divider">{VIEW_WORD[turn.context.view]}</p>}
      <div className="gw-assistant__user">
        <span className="gw-sr-only">Tú: </span>
        {turn.user_text}
      </div>
      <div className="gw-assistant__reply gw-copiloto__reply">
        <span className="gw-sr-only">Copiloto: </span>
        {turn.status === 'capped' && <span className="gw-badge gw-badge--warning">Sin IA: se alcanzó el límite de uso del copiloto</span>}
        {turn.status === 'failed' && <span className="gw-badge gw-badge--danger">No pudo responder</span>}
        {/* The text of the model is plain text: no markdown, links or images (stray marks are removed). */}
        <p className="gw-copiloto__plain">{plainReply(turn.text)}</p>
        {turn.evidence_links.length > 0 && (
          <ul className="gw-copiloto__links" aria-label="Evidencia citada">
            {turn.evidence_links.map((link) => {
              const href = turn.context.view === 'cubicacion' ? evidenceHref(projectId, turn.context.revision_id, onDraft, link.page_id) : null;
              return (
                <li key={link.evidence_id}>
                  {href ? (
                    <Link className="gw-btn gw-btn--text gw-btn--sm" to={href} onClick={onLeave}>
                      Abrir hoja: {link.label}
                    </Link>
                  ) : (
                    <span className="gw-muted gw-copiloto__plain">{link.label}</span>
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
          <div className="gw-copiloto__afinar" role="group" aria-label={turn.afinar.tema}>
            <p className="gw-copiloto__afinar-tema">{turn.afinar.tema}</p>
            <ul className="gw-assistant__suggestions">
              {turn.afinar.opciones.map((option) => (
                <li key={option}>
                  <button type="button" className="gw-assistant__suggestion" disabled={thinking} onClick={() => onAfinar(option)}>
                    {option}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The copiloto of the project in the side panel (reference spec 013): in Cubicación, Estudio and Propuesta it talks
 * with the model about the view that is open (the chip), reads only this project, and turns what the person asks into
 * proposals that are written only when the person confirms them. The questions of the view are its quick prompts.
 */
export function CopilotoDock({ projectId, route }: { projectId: string; route: CopilotoRoute }) {
  const isOpen = useAssistantStore((s) => s.isOpen);
  const closePanel = useAssistantStore((s) => s.close);
  const focus = useCopilotoUiStore((s) => s.focus);
  const setFocus = useCopilotoUiStore((s) => s.setFocus);
  const view = useViewAgentStore((s) => s.view);
  const narrow = useMediaQuery(DOCK_NARROW_QUERY);
  const revisionId = route.view === 'cubicacion' ? route.revisionId : undefined;
  const revision = useCubicacion(projectId, revisionId);
  const feedback = useCubicacionFeedback(projectId, revisionId);
  const revisionStatus: RevisionStatus | undefined = revision.data?.status;
  const context = contextOf(route, focus);
  const history = useCopilotoHistory(projectId);
  const send = useSendCopiloto(projectId);
  const confirm = useConfirmProposal(projectId, context);
  const dismiss = useDismissProposal(projectId);
  const reset = useResetCopiloto(projectId);
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const [reviewer, setReviewer] = useState(savedReviewer);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const inputId = useId();
  const thinking = send.isPending;
  const turns = history.data?.turns ?? [];
  const lastUsage = turns.at(-1)?.usage;
  const capReached = lastUsage ? lastUsage.cap_usd > 0 && lastUsage.spent_usd >= lastUsage.cap_usd : false;
  const draftRevisionId = revisionStatus === 'draft' && revisionId ? revisionId : null;
  const prompts = view && view.labels.length > 0 ? view.labels : (context ? STARTERS[context.view] : []);

  // Opening puts the cursor in the message box.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpen.current) inputRef.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  // Follow the end of the conversation unless the person scrolled up.
  useLayoutEffect(() => {
    const element = transcriptRef.current;
    if (element && stick.current) element.scrollTop = element.scrollHeight;
  });

  function close() {
    closePanel();
    document.getElementById(ASSISTANT_BUTTON_ID)?.focus();
  }

  /** A link that leaves the panel closes it where it covers the page. */
  const onLeave = () => {
    if (narrow) closePanel();
  };

  function submit(content: string, via: 'texto' | 'afinar') {
    const text = content.trim();
    if (!text || thinking || !context || capReached) return;
    stick.current = true;
    // A quick prompt or an option disappears once sent: the focus goes back to the message box, not to the page.
    if (via === 'afinar' || document.activeElement !== inputRef.current) inputRef.current?.focus({ preventScroll: true });
    // The box empties as soon as the message goes (the reply can take a minute); if it fails, the text comes back
    // unless the person has already started typing something else.
    if (via === 'texto') setDraft('');
    send.mutate(
      { content: text, via, context },
      {
        onError: () => {
          if (via === 'texto') setDraft((current) => current || content);
        },
      },
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submit(draft, 'texto');
  }

  function confirmProposal(proposal: ProjectProposal, name: string) {
    confirm.mutate(
      { proposal, reviewer: name },
      {
        onSuccess: (result) => {
          if (proposal.confirm_via === 'server') {
            saveReviewer(name);
            setReviewer(name);
          }
          if (result.kind === 'revision') {
            onLeave();
            navigate(paths.cubicacionRevision(projectId, result.id));
          }
        },
      },
    );
  }

  const confirming = (proposal: ProjectProposal) => confirm.isPending && confirm.variables?.proposal.proposal_id === proposal.proposal_id;
  const busyWith = (proposal: ProjectProposal) => confirming(proposal) || (dismiss.isPending && dismiss.variables === proposal.proposal_id);
  const problemOf = (proposal: ProjectProposal) => {
    if (confirm.error && confirm.variables?.proposal.proposal_id === proposal.proposal_id) return errorMessage(confirm.error);
    if (dismiss.error && dismiss.variables === proposal.proposal_id) return errorMessage(dismiss.error);
    return null;
  };
  const orphanConfirmError =
    confirm.error && !turns.some((turn) => turn.proposals.some((candidate) => candidate.proposal_id === confirm.variables?.proposal.proposal_id)) ? confirm.error : null;

  const chip = context ? chipLabel(context, revision.data?.revision_number) : null;
  const empty = !history.isPending && !history.error && turns.length === 0 && !thinking;

  return (
    <section
      id={ASSISTANT_PANEL_ID}
      className="gw-panel gw-assistant gw-assistant--dock gw-copiloto"
      aria-label="Copiloto"
      hidden={!isOpen}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <header className="gw-panel__head gw-assistant__head">
        <Sparkles className="gw-assistant__mark" aria-hidden="true" />
        <div className="gw-assistant__titles">
          <h2 className="gw-panel__title">Copiloto</h2>
          <p className="gw-assistant__subtitle">Propone cambios; tú confirmas</p>
        </div>
        <button
          type="button"
          className="gw-icon-btn gw-icon-btn--sm"
          aria-label="Nueva conversación"
          title="Nueva conversación"
          disabled={thinking || reset.isPending || turns.length === 0}
          onClick={() => reset.mutate()}
        >
          <MessageSquarePlus aria-hidden="true" />
        </button>
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar" title="Cerrar" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </header>

      {context && (
        <div className="gw-copiloto__context">
          <span className="gw-sr-only">Hablamos de</span>
          {revisionId ? (
            <div className="gw-segmented gw-copiloto__segmented" role="group" aria-label="Contexto del copiloto">
              <button type="button" aria-pressed={focus === 'cubicacion'} onClick={() => setFocus('cubicacion')}>
                {chipLabel({ view: 'cubicacion', revision_id: revisionId }, revision.data?.revision_number)}
              </button>
              <button type="button" aria-pressed={focus === 'estudio'} onClick={() => setFocus('estudio')}>
                Estudio
              </button>
            </div>
          ) : (
            <span className="gw-chip gw-chip--ink" data-testid="copiloto-context">
              {chip}
            </span>
          )}
        </div>
      )}
      {draftRevisionId && focus === 'cubicacion' && (
        <p className="gw-copiloto__notice" role="note">
          Las cifras son de la revisión madre; lo que edites en planos se ve al cerrar.
        </p>
      )}

      <div
        ref={transcriptRef}
        className="gw-assistant__transcript"
        aria-live="polite"
        onScroll={(event) => {
          const el = event.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_DISTANCE_PX;
        }}
      >
        {history.isPending && (
          <div className="gw-assistant__loading" role="status">
            <div className="gw-skeleton" />
            <div className="gw-skeleton" />
            <span className="gw-sr-only">Cargando la conversación</span>
          </div>
        )}
        {history.error && (
          <div className="gw-alert gw-copiloto__error" role="alert">
            <span>{errorMessage(history.error)}</span>
            <button type="button" className="gw-btn gw-btn--sm" onClick={() => void history.refetch()}>
              <RotateCw aria-hidden="true" /> Reintentar
            </button>
          </div>
        )}
        {empty && (
          <div className="gw-assistant__empty gw-copiloto__empty">
            <h3>¿En qué te ayudo?</h3>
            <p className="gw-muted">
              Pregúntame por {context ? VIEW_WORD[context.view].toLowerCase() : 'el proyecto'}: lo explico con los datos del proyecto y preparo los cambios para que los confirmes.
            </p>
            {prompts.length > 0 && (
              <ul className="gw-assistant__suggestions" aria-label="Preguntas rápidas">
                {prompts.map((text) => (
                  <li key={text}>
                    <button type="button" className="gw-assistant__suggestion" onClick={() => submit(text, 'texto')}>
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {turns.map((turn, index) => (
          <Turn
            key={turn.message_id}
            turn={turn}
            projectId={projectId}
            showContext={index > 0 && turns[index - 1].context.view !== turn.context.view}
            draftRevisionId={draftRevisionId}
            last={index === turns.length - 1 && !thinking}
            thinking={thinking}
            onAfinar={(option) => submit(option, 'afinar')}
            onLeave={onLeave}
            renderProposal={(proposal) => (
              <ProposalCard
                proposal={proposal}
                busy={busyWith(proposal)}
                problem={problemOf(proposal)}
                reviewer={reviewer}
                feedback={feedback.data}
                onConfirm={(name) => confirmProposal(proposal, name)}
                onDismiss={() => dismiss.mutate(proposal.proposal_id)}
              />
            )}
          />
        ))}
        {thinking && send.variables && (
          <>
            <div className="gw-assistant__user">{send.variables.content}</div>
            <div className="gw-assistant__status">
              <span className="gw-assistant__spinner" aria-hidden="true" />
              <span role="status">Pensando</span>
            </div>
          </>
        )}
        {!empty && !thinking && turns.length > 0 && prompts.length > 0 && !turns.at(-1)?.afinar && (
          <ul className="gw-assistant__suggestions gw-assistant__follow-ups" aria-label="Preguntas rápidas">
            {prompts.slice(0, 3).map((text) => (
              <li key={text}>
                <button type="button" className="gw-assistant__suggestion" onClick={() => submit(text, 'texto')}>
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(send.error || reset.error || orphanConfirmError) && (
        <div className="gw-alert gw-assistant__alert" role="alert">
          <span>{errorMessage(send.error ?? reset.error ?? orphanConfirmError)}</span>
        </div>
      )}

      <footer className="gw-assistant__composer">
        {capReached && <p className="gw-assistant__cap">La conversación llegó a su límite de uso. Inicia una nueva.</p>}
        <div className="gw-assistant__input">
          <label className="gw-sr-only" htmlFor={inputId}>
            Mensaje al copiloto
          </label>
          <textarea
            ref={inputRef}
            id={inputId}
            className="gw-textarea gw-assistant__field"
            rows={1}
            maxLength={MAX_LENGTH}
            placeholder={context?.view === 'cubicacion' ? 'Ej.: ¿de dónde sale el 1.2?' : 'Ej.: ¿qué falta para presupuestar?'}
            value={draft}
            disabled={capReached || !context}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <div className="gw-assistant__actions">
            <button
              type="button"
              className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--primary gw-assistant__send"
              aria-label={thinking ? 'Pensando' : 'Enviar'}
              title="Enviar"
              aria-busy={thinking}
              disabled={thinking || draft.trim() === '' || capReached || !context}
              onClick={() => submit(draft, 'texto')}
            >
              <ArrowUp aria-hidden="true" />
            </button>
          </div>
        </div>
        <p className="gw-assistant__note">
          Respuestas de IA sobre este proyecto: nada se guarda sin que lo confirmes.
          {lastUsage && lastUsage.cap_usd > 0 && lastUsage.spent_usd >= lastUsage.cap_usd * USAGE_SHOWN_FROM && (
            <span className="gw-assistant__usage gw-assistant__usage--high">{usageText(lastUsage.spent_usd, lastUsage.cap_usd)}</span>
          )}
        </p>
      </footer>
    </section>
  );
}
