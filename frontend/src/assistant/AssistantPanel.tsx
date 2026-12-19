import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUp, CircleCheck, CircleX, MessageSquarePlus, Mic, MicOff, Sparkles, Square, TriangleAlert, Undo2, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { AssistantMessage } from '../api/assistant';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { useMediaQuery } from '../app/useMediaQuery';
import { useActiveCondition } from '../conditions/queries';
import { STAGES, type StageId } from '../project/stages';
import './assistant.css';
import { Markdown } from './markdown';
import { ASSISTANT_BUTTON_ID, ASSISTANT_PANEL_ID, useAssistantStore } from './store';
import { assistantSuggestions, stageSuggestions } from './suggestions';
import { propuestasDe, type AccionPropuesta } from './viewAgent/acciones';
import { AgentReply } from './viewAgent/AgentReply';
import { currentViewContext, useViewAgentStore } from './viewAgent/registry';
import { routeText } from './viewAgent/route';
import { EYEBROW } from './viewAgent/roles';
import { useAgentThread, type ThreadEntry } from './viewAgent/useAgentThread';
import {
  clock,
  confirmationSubline,
  joinActivities,
  receiptText,
  resolutionText,
  TEXTS,
  usageText,
} from './texts';
import { useAssistant, type LiveActivity, type UseAssistantOptions } from './useAssistant';
import { appendDictated, useDictation } from './useDictation';

const STICK_DISTANCE_PX = 80;
const WRITING_MS = 3000;
const MAX_LENGTH = 8000;
/** Spending is shown only from this share of the cap: before that it is noise. */
const USAGE_SHOWN_FROM = 0.6;
/** Below this width the docked panel covers the page instead of sitting beside it (assistant.css says the same). */
const DOCK_NARROW_QUERY = '(width < 1100px)';

export type AssistantPanelProps = UseAssistantOptions & {
  projectId: string;
  pageId: string;
  /** The stage of the project the assistant is in: adds three example prompts for it. Without it, none. */
  stage?: StageId;
  /**
   * Whether an assistant with a model stands behind the panel (the editor). Without it the panel only answers the
   * questions of the view from the data of the project, and never asks the API anything.
   */
  backend?: boolean;
  /** `column`: a column of the editor. `dock`: beside the page of a view of the project (a drawer when narrow). */
  placement?: 'column' | 'dock';
};

/**
 * The assistant column of the editor. It stays mounted while closed, so a running
 * answer, the draft and the conversation survive closing it. The header button
 * (AskButton) opens it.
 */
export function AssistantPanel({ projectId, pageId, ...options }: AssistantPanelProps) {
  // The conversation belongs to the project: a different project starts from scratch.
  return <AssistantChat key={projectId} projectId={projectId} pageId={pageId} {...options} />;
}

function AssistantChat({ projectId, pageId, stage, sleep, backend = true, placement = 'column' }: AssistantPanelProps) {
  const api = useApi();
  const isOpen = useAssistantStore((s) => s.isOpen);
  const closePanel = useAssistantStore((s) => s.close);
  const [draft, setDraft] = useState('');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const newConversationRef = useRef<HTMLButtonElement>(null);
  const keepConversationRef = useRef<HTMLButtonElement>(null);
  const { state, messages, send, decide, stop, stopBusy, reset, undo, reload, dismissError } = useAssistant(projectId, pageId, { sleep, enabled: backend });
  const view = useViewAgentStore((s) => s.view);
  const thread = useAgentThread(view?.id ?? null);
  const narrow = useMediaQuery(DOCK_NARROW_QUERY);
  // A load that failed leaves no assistant to ask; the questions of the view are still answered.
  const backendAvailable = backend && state.phase !== 'loadFailed';
  // A conversation that failed to load still has the questions of the view to answer.
  const canAsk = state.phase === 'idle' || (state.phase === 'loadFailed' && view !== null);
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId), enabled: pageId !== '' });
  const condition = useActiveCondition(projectId);

  const running = state.phase === 'running' || state.phase === 'stopping';
  const usage = state.live?.usage ?? state.history?.conversation ?? null;
  const spent = usage?.spent_usd ?? 0;
  const cap = usage?.cap_usd ?? 0;
  const capReached = cap > 0 && spent >= cap;
  const dictation = useDictation((text) => setDraft((current) => appendDictated(current, text)));
  const { cancel: cancelDictation } = dictation;
  // What is being heard shows in the box after the typed text until it is final.
  const shown = dictation.interim ? appendDictated(draft, dictation.interim) : draft;

  // A closed panel leaves no question open.
  if (!isOpen && confirmingReset) setConfirmingReset(false);

  // A failed send gives the text back, unless the person already typed something new.
  const returned = state.returnedDraft;
  const [seenDraft, setSeenDraft] = useState(0);
  if (returned && returned.n !== seenDraft) {
    setSeenDraft(returned.n);
    setDraft((current) => (current === '' ? returned.text : current));
  }

  // Opening puts the cursor in the message box; closing turns the microphone off.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpen.current) inputRef.current?.focus();
    if (!isOpen) cancelDictation();
    wasOpen.current = isOpen;
  }, [isOpen, cancelDictation]);

  // Asking before deleting: the safe choice gets the focus.
  useEffect(() => {
    if (confirmingReset) keepConversationRef.current?.focus();
  }, [confirmingReset]);

  /** A new conversation deletes the current one: ask first, unless there is nothing to lose. */
  function requestReset() {
    if (messages.length === 0 && thread.entries.length === 0) startOver();
    else setConfirmingReset(true);
  }

  /** The thread of the view goes; the conversation of the backend goes only if there is one. */
  function startOver() {
    thread.clear();
    if (backend) void reset();
  }

  function keepConversation() {
    setConfirmingReset(false);
    newConversationRef.current?.focus();
  }

  function confirmReset() {
    setConfirmingReset(false);
    startOver();
    inputRef.current?.focus();
  }

  function close() {
    setConfirmingReset(false);
    cancelDictation();
    closePanel();
    document.getElementById(ASSISTANT_BUTTON_ID)?.focus();
  }

  function submit() {
    // What is on screen is what is sent, the words still being heard included.
    const text = shown.trim();
    if (!text || !canAsk || capReached) return;
    cancelDictation();
    dictation.clearError();
    setDraft('');
    const route = routeText(text, currentViewContext(), backendAvailable);
    if (route.kind === 'backend') {
      send(text);
    } else if (route.kind === 'local') {
      // Computed now, from the data of this moment; nothing is sent anywhere.
      thread.add(text, { kind: 'answer', answer: route.question.answer() }, messages.length);
    } else {
      thread.add(text, { kind: 'unavailable', labels: view?.labels ?? [], hasView: (view?.labels.length ?? 0) > 0 }, messages.length);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  /** An example prompt fills the box; the person still sends it. */
  function suggest(text: string) {
    setDraft(text);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // After React writes the value: cursor at the end.
    requestAnimationFrame(() => input.setSelectionRange(text.length, text.length));
  }

  const suggestions = assistantSuggestions({
    scaled: page.data ? page.data.scale !== null : true,
    condition: condition ? { name: condition.name, kind: condition.kind } : null,
  });

  const stageLabel = STAGES.find((s) => s.id === stage)?.label;
  const stagePrompts = stage && stageLabel ? { label: stageLabel, prompts: stageSuggestions(stage) } : null;

  const lastReceiptId = [...messages].reverse().find((m) => m.role === 'receipt')?.id;
  const lastCardIndex = messages.findLastIndex((m) => m.role === 'confirmation');
  const lastUserIndex = messages.findLastIndex((m) => m.role === 'user');
  // Without the view's questions a failed load leaves nothing to ask; with them, those are still answered.
  const loadBlocked = backend && (state.phase === 'loading' || (state.phase === 'loadFailed' && !view));
  const inputDisabled = loadBlocked || capReached;
  const viewPrompts = view && view.labels.length > 0 ? { label: TEXTS.viewSuggestions(view.name), prompts: view.labels } : null;
  const title = view?.title ?? TEXTS.title;
  const proposals = inputDisabled ? [] : propuestasDe(projectId);
  const docked = placement === 'dock';
  /** Other questions of the view to try, in the panels that have nothing but them. */
  const asked = new Set(thread.entries.map((entry) => entry.user));
  const followUps = !backend && thread.entries.length > 0 ? (view?.labels ?? []).filter((label) => !asked.has(label)).slice(0, 3) : [];

  function renderMessage(message: AssistantMessage, index: number): ReactNode {
          if (message.role === 'user') {
            if (isDecisionEcho(message, messages[index - 1])) return null;
            return (
              <div key={message.id} className="gw-assistant__user">
                {message.content}
              </div>
            );
          }
          if (message.role === 'assistant') {
            return (
              <div key={message.id} className="gw-assistant__reply">
                <Markdown text={message.content} />
              </div>
            );
          }
          if (message.role === 'confirmation') {
            const stale = state.phase === 'idle' && message.payload.status === 'pending' && (index !== lastCardIndex || lastUserIndex > index);
            return (
              <ConfirmationCard
                key={message.id}
                message={message}
                stale={stale}
                actionable={state.phase === 'idle' && !stale}
                onDecide={(decision) => decide(message.payload.confirmation_id ?? '', decision, decision === 'confirm' ? (message.payload.confirm_label ?? TEXTS.confirmed) : TEXTS.cancel)}
              />
            );
          }
          return (
            <ReceiptCard
              key={message.id}
              message={message}
              latest={message.id === lastReceiptId}
              busy={state.phase !== 'idle' || state.undoing !== null}
              onUndo={(turnId) => void undo(turnId)}
            />
          );
  }

  /** The questions answered from the data that were asked when the conversation had `index` messages (the last position takes the rest). */
  function answersAt(index: number): ReactNode {
    const here = thread.entries.filter((entry) => (index >= messages.length ? entry.anchor >= messages.length : entry.anchor === index));
    return here.map((entry) => <LocalExchange key={entry.id} entry={entry} onSuggest={suggest} thread={thread} onLeave={() => narrow && closePanel()} />);
  }

  return (
    <section
      id={ASSISTANT_PANEL_ID}
      className={docked ? 'gw-panel gw-assistant gw-assistant--dock' : 'gw-panel gw-editor__assistant gw-assistant'}
      aria-label={title}
      hidden={!isOpen}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Escape first ends the dictation; a second one closes the panel.
        if (dictation.listening) dictation.stop();
        else close();
      }}
    >
      <header className="gw-panel__head gw-assistant__head">
        <Sparkles className="gw-assistant__mark" aria-hidden="true" />
        <div className="gw-assistant__titles">
          {view && <p className="gw-assistant__eyebrow">{EYEBROW}</p>}
          <h2 className="gw-panel__title">{title}</h2>
          {view && <p className="gw-assistant__subtitle">{view.heading}</p>}
        </div>
        <button
          ref={newConversationRef}
          type="button"
          className="gw-icon-btn gw-icon-btn--sm"
          aria-label={TEXTS.newConversation}
          title={TEXTS.newConversation}
          aria-expanded={confirmingReset}
          disabled={state.phase !== 'idle' || (!backend && thread.entries.length === 0)}
          onClick={requestReset}
        >
          <MessageSquarePlus aria-hidden="true" />
        </button>
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={TEXTS.close} title={TEXTS.close} onClick={close}>
          <X aria-hidden="true" />
        </button>
      </header>

      {confirmingReset && (
        <div
          role="alertdialog"
          aria-label={TEXTS.newConversation}
          aria-describedby={`${ASSISTANT_PANEL_ID}-reset`}
          className="gw-assistant__confirm"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            // Escape answers the question; it does not close the panel.
            event.stopPropagation();
            keepConversation();
          }}
        >
          <p id={`${ASSISTANT_PANEL_ID}-reset`}>{TEXTS.resetQuestion}</p>
          <div className="gw-assistant__confirm-actions">
            <button ref={keepConversationRef} type="button" className="gw-btn gw-btn--sm" onClick={keepConversation}>
              {TEXTS.cancel}
            </button>
            <button type="button" className="gw-btn gw-btn--sm gw-btn--danger-solid" onClick={confirmReset}>
              {TEXTS.resetConfirm}
            </button>
          </div>
        </div>
      )}

      <Transcript
        loading={backend && state.phase === 'loading'}
        empty={messages.length === 0 && thread.entries.length === 0 && !running && !(backend && state.phase === 'loading')}
        suggestions={inputDisabled || !backend ? [] : suggestions}
        stagePrompts={inputDisabled || !backend ? null : stagePrompts}
        viewPrompts={inputDisabled ? null : viewPrompts}
        followUps={followUps}
        proposals={proposals}
        onLeave={() => narrow && closePanel()}
        noQuestions={!backend && !viewPrompts}
        onSuggest={suggest}
        status={running ? <StatusLine phase={state.phase} reconnecting={state.reconnecting} startedAt={state.live?.startedAt ?? 0} lastDeltaAt={state.live?.lastDeltaAt ?? null} activities={state.live?.activities ?? []} /> : null}
      >
        {messages.map((message, index) => (
          <Fragment key={message.id}>
            {answersAt(index)}
            {renderMessage(message, index)}
          </Fragment>
        ))}
        {answersAt(messages.length)}
      </Transcript>

      {state.error && (
        <div className="gw-alert gw-assistant__alert" role="alert">
          <span>{state.error.message}</span>
          {state.error.busy && (
            <button type="button" className="gw-btn" onClick={() => void stopBusy()}>
              {TEXTS.stopBusy}
            </button>
          )}
          {state.error.reload && (
            <button type="button" className="gw-btn" onClick={reload}>
              {state.phase === 'loadFailed' && !state.history ? TEXTS.retry : TEXTS.reloadConversation}
            </button>
          )}
          {!state.error.reload && !state.error.busy && (
            <button type="button" className="gw-icon-btn" aria-label={TEXTS.close} onClick={dismissError}>
              <X aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <footer className="gw-assistant__composer">
        {capReached && <p className="gw-assistant__cap">{TEXTS.capReached}</p>}
        <div className="gw-assistant__input">
          <textarea
            ref={inputRef}
            className="gw-textarea gw-assistant__field"
            aria-label={TEXTS.messageLabel}
            data-testid="assistant_message_input"
            rows={1}
            maxLength={MAX_LENGTH}
            placeholder={backend ? TEXTS.placeholder : TEXTS.placeholderLocal}
            value={shown}
            disabled={inputDisabled}
            readOnly={dictation.listening}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <div className="gw-assistant__actions">
            {dictation.supported && (
              <button
                type="button"
                className="gw-icon-btn gw-icon-btn--sm gw-assistant__mic"
                aria-label={TEXTS.dictate}
                aria-pressed={dictation.listening}
                title={dictation.listening ? TEXTS.stopDictation : TEXTS.dictate}
                data-testid="assistant_dictate_button"
                disabled={inputDisabled || running}
                onClick={dictation.toggle}
              >
                {dictation.listening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
              </button>
            )}
            {running ? (
              <button
                type="button"
                className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled gw-assistant__send"
                aria-label={TEXTS.stop}
                title={TEXTS.stop}
                data-testid="assistant_stop_button"
                disabled={state.phase === 'stopping'}
                onClick={() => void stop()}
              >
                <Square aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--primary gw-assistant__send"
                aria-label={TEXTS.send}
                title={TEXTS.send}
                data-testid="assistant_send_button"
                disabled={shown.trim() === '' || !canAsk || capReached}
                onClick={submit}
              >
                <ArrowUp aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {dictation.error && (
          <p className="gw-assistant__dictation-error" role="status">
            {dictation.error}
          </p>
        )}
        <p className="gw-assistant__note">
          {backend ? TEXTS.note : TEXTS.noteLocal}
          {usage && cap > 0 && spent >= cap * USAGE_SHOWN_FROM && (
            <span className="gw-assistant__usage gw-assistant__usage--high">{usageText(spent, cap)}</span>
          )}
        </p>
      </footer>
    </section>
  );
}

function Transcript({
  loading,
  empty,
  suggestions,
  stagePrompts,
  viewPrompts,
  followUps,
  proposals,
  onLeave,
  noQuestions,
  onSuggest,
  status,
  children,
}: {
  loading: boolean;
  empty: boolean;
  suggestions: string[];
  stagePrompts: { label: string; prompts: readonly string[] } | null;
  /** The questions of the view that is open, answered from the data of the project. */
  viewPrompts: { label: string; prompts: readonly string[] } | null;
  /** More questions of the view, under the answers. */
  followUps: readonly string[];
  /** What the agent proposes in this project, at the top. */
  proposals: readonly AccionPropuesta[];
  onLeave: () => void;
  /** A panel with no model and no question of its own to offer. */
  noQuestions: boolean;
  onSuggest: (text: string) => void;
  status: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Follow the end of the conversation unless the person scrolled up more than 80 px.
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && stick.current) element.scrollTop = element.scrollHeight;
  });

  return (
    <div
      ref={ref}
      className="gw-assistant__transcript"
      onScroll={(event) => {
        const el = event.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_DISTANCE_PX;
      }}
    >
      {proposals.length > 0 && <Proposals proposals={proposals} onLeave={onLeave} />}
      {loading && (
        <div className="gw-assistant__loading" role="status">
          <div className="gw-skeleton" />
          <div className="gw-skeleton" />
          <span className="gw-sr-only">{TEXTS.loading}</span>
        </div>
      )}
      {empty && (
        <div className="gw-assistant__empty">
          <h3>{TEXTS.emptyTitle}</h3>
          {viewPrompts && (
            <ul className="gw-assistant__suggestions" aria-label={viewPrompts.label}>
              {viewPrompts.prompts.map((text) => (
                <li key={text}>
                  <button type="button" className="gw-assistant__suggestion" onClick={() => onSuggest(text)}>
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {noQuestions && <p className="gw-muted">{TEXTS.noViewQuestions}</p>}
          {suggestions.length > 0 && (
            <ul className="gw-assistant__suggestions" aria-label={TEXTS.suggestions}>
              {suggestions.map((text) => (
                <li key={text}>
                  <button type="button" className="gw-assistant__suggestion" onClick={() => onSuggest(text)}>
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {stagePrompts && (
            <ul className="gw-assistant__suggestions" aria-label={TEXTS.stageSuggestions(stagePrompts.label)}>
              {stagePrompts.prompts.map((text) => (
                <li key={text}>
                  <button type="button" className="gw-assistant__suggestion" onClick={() => onSuggest(text)}>
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {children}
      {followUps.length > 0 && (
        <ul className="gw-assistant__suggestions gw-assistant__follow-ups" aria-label={TEXTS.moreQuestions}>
          {followUps.map((text) => (
            <li key={text}>
              <button type="button" className="gw-assistant__suggestion" onClick={() => onSuggest(text)}>
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
      {status}
    </div>
  );
}

/** «Lo que propongo aquí»: up to three things the agent would do now, each with its reason. */
function Proposals({ proposals, onLeave }: { proposals: readonly AccionPropuesta[]; onLeave: () => void }) {
  return (
    <section className="gw-assistant__proposals" aria-label={TEXTS.proposals} data-testid="agent_proposals">
      <h3>{TEXTS.proposals}</h3>
      <ul>
        {proposals.map((proposal) => (
          <li key={proposal.id}>
            <p className="gw-assistant__proposal-title">{proposal.titulo}</p>
            <p className="gw-muted">{proposal.porque}</p>
            {proposal.to && (
              <Link to={proposal.to} className="gw-btn gw-btn--sm" aria-label={`Ver: ${proposal.titulo}`} onClick={onLeave}>
                Ver
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One question answered from the data, with its answer. */
function LocalExchange({
  entry,
  onSuggest,
  thread,
  onLeave,
}: {
  entry: ThreadEntry;
  onSuggest: (text: string) => void;
  thread: ReturnType<typeof useAgentThread>;
  onLeave: () => void;
}) {
  return (
    <>
      <div className="gw-assistant__user">{entry.user}</div>
      <AgentReply entry={entry} onSuggest={onSuggest} onAction={(index, state) => thread.setAction(entry.id, index, state)} onLeave={onLeave} />
    </>
  );
}

function StatusLine({
  phase,
  reconnecting,
  startedAt,
  lastDeltaAt,
  activities,
}: {
  phase: string;
  reconnecting: boolean;
  startedAt: number;
  lastDeltaAt: number | null;
  activities: LiveActivity[];
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const running = activities.filter((a) => a.status === 'running').map((a) => a.text);
  let label: string = TEXTS.thinking;
  if (phase === 'stopping') label = TEXTS.stopping;
  else if (reconnecting) label = TEXTS.reconnecting;
  else if (lastDeltaAt !== null && now - lastDeltaAt < WRITING_MS) label = TEXTS.writing;
  else if (running.length > 0) label = joinActivities(running);

  return (
    <div className="gw-assistant__status">
      <span className="gw-assistant__spinner" aria-hidden="true" />
      <span role="status" data-testid="assistant_status">
        {label}
      </span>
      <span className="gw-num gw-muted gw-assistant__clock">{clock((now - startedAt) / 1000)}</span>
    </div>
  );
}

/**
 * The user's "Aplicar" or "Cancelar" right after a resolved card: the card already shows the decision,
 * and the bubble below it read as if it came after the result. The backend stores it as a plain user message.
 */
function isDecisionEcho(message: AssistantMessage, previous: AssistantMessage | undefined): boolean {
  if (previous?.role !== 'confirmation' || previous.payload.status === 'pending') return false;
  return message.content === previous.payload.confirm_label || message.content === TEXTS.cancel;
}

function ConfirmationCard({
  message,
  stale,
  actionable,
  onDecide,
}: {
  message: AssistantMessage;
  stale: boolean;
  actionable: boolean;
  onDecide: (decision: 'confirm' | 'cancel') => void;
}) {
  const payload = message.payload;
  const status = stale ? 'expired' : (payload.status ?? 'pending');

  if (status !== 'pending') {
    return (
      <div className={status === 'confirmed' ? 'gw-assistant__resolved gw-assistant__resolved--confirmed' : 'gw-assistant__resolved'}>
        {status === 'confirmed' ? <CircleCheck aria-hidden="true" /> : <CircleX aria-hidden="true" />}
        <div>
          {status === 'confirmed' && payload.result ? <Markdown text={payload.result} /> : <p>{resolutionText(status)}</p>}
          {payload.detail && <p className="gw-muted">{payload.detail}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="gw-assistant__card" role="group" aria-label={payload.label ?? message.content}>
      <p className="gw-assistant__card-label">
        <TriangleAlert aria-hidden="true" />
        {payload.label}
      </p>
      <p className="gw-assistant__card-title">{payload.title ?? message.content}</p>
      <p className="gw-muted">{confirmationSubline(payload)}</p>
      {actionable && (
        <div className="gw-assistant__card-actions">
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" data-testid="assistant_confirmation_confirm_button" onClick={() => onDecide('confirm')}>
            {payload.confirm_label}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost gw-btn--sm" data-testid="assistant_confirmation_cancel_button" onClick={() => onDecide('cancel')}>
            {TEXTS.cancel}
          </button>
        </div>
      )}
    </div>
  );
}

function ReceiptCard({
  message,
  latest,
  busy,
  onUndo,
}: {
  message: AssistantMessage;
  latest: boolean;
  busy: boolean;
  onUndo: (turnId: string) => void;
}) {
  const receipt = message.payload.receipt;
  if (!receipt) return null;
  const undone = message.payload.undo_result;
  const canUndo = latest && receipt.undoable && !undone;

  return (
    <div className={undone ? 'gw-assistant__receipt gw-assistant__receipt--undone' : 'gw-assistant__receipt'}>
      <p>{receiptText(receipt)}</p>
      {undone ? (
        <p className="gw-muted">{TEXTS.undone}</p>
      ) : (
        <button
          type="button"
          className="gw-btn"
          data-testid="assistant_undo_button"
          disabled={!canUndo || busy}
          title={canUndo ? undefined : TEXTS.undoNotLatest}
          onClick={() => onUndo(receipt.turn_id)}
        >
          <Undo2 aria-hidden="true" />
          {TEXTS.undo}
        </button>
      )}
    </div>
  );
}
