import { ArrowUp, CircleCheck, CircleX, MessageSquarePlus, Sparkles, Square, TriangleAlert, Undo2, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { AssistantMessage } from '../api/assistant';
import './assistant.css';
import { Markdown } from './markdown';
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

const STICK_DISTANCE_PX = 80;
const WRITING_MS = 3000;
const MAX_LENGTH = 8000;

export type AssistantPanelProps = UseAssistantOptions & { projectId: string; pageId: string };

/** Button in the editor bar plus the floating chat of the assistant. */
export function AssistantPanel({ projectId, pageId, ...options }: AssistantPanelProps) {
  // The conversation belongs to the project: a different project starts from scratch.
  return <AssistantChat key={projectId} projectId={projectId} pageId={pageId} {...options} />;
}

function AssistantChat({ projectId, pageId, sleep }: AssistantPanelProps) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const toggleRef = useRef<HTMLButtonElement>(null);
  const { state, messages, send, decide, stop, stopBusy, reset, undo, reload, dismissError } = useAssistant(projectId, pageId, { sleep });

  const running = state.phase === 'running' || state.phase === 'stopping';
  const usage = state.live?.usage ?? state.history?.conversation ?? null;
  const spent = usage?.spent_usd ?? 0;
  const cap = usage?.cap_usd ?? 0;
  const capReached = cap > 0 && spent >= cap;

  // A failed send gives the text back, unless the person already typed something new.
  const returned = state.returnedDraft;
  const [seenDraft, setSeenDraft] = useState(0);
  if (returned && returned.n !== seenDraft) {
    setSeenDraft(returned.n);
    setDraft((current) => (current === '' ? returned.text : current));
  }

  function close() {
    setOpen(false);
    toggleRef.current?.focus();
  }

  function submit() {
    const text = draft.trim();
    if (!text || state.phase !== 'idle' || capReached) return;
    setDraft('');
    send(text);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  const lastReceiptId = [...messages].reverse().find((m) => m.role === 'receipt')?.id;
  const lastCardIndex = messages.findLastIndex((m) => m.role === 'confirmation');
  const lastUserIndex = messages.findLastIndex((m) => m.role === 'user');

  return (
    <div className="gw-assistant">
      <button
        ref={toggleRef}
        type="button"
        className="gw-btn gw-assistant__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        data-testid="assistant_toggle"
        onClick={() => setOpen((value) => !value)}
      >
        <Sparkles aria-hidden="true" />
        {TEXTS.toggle}
      </button>

      <section
        id={panelId}
        className="gw-panel gw-assistant__panel"
        aria-label={TEXTS.title}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <header className="gw-panel__head gw-assistant__head">
          <h2 className="gw-panel__title">{TEXTS.title}</h2>
          <span className="gw-badge">{TEXTS.beta}</span>
          <span className="gw-assistant__spacer" />
          <button
            type="button"
            className="gw-icon-btn"
            aria-label={TEXTS.newConversation}
            title={TEXTS.newConversation}
            disabled={state.phase !== 'idle'}
            onClick={() => void reset()}
          >
            <MessageSquarePlus aria-hidden="true" />
          </button>
          <button type="button" className="gw-icon-btn" aria-label={TEXTS.close} title={TEXTS.close} onClick={close}>
            <X aria-hidden="true" />
          </button>
        </header>

        <Transcript
          loading={state.phase === 'loading'}
          empty={messages.length === 0 && !running && state.phase !== 'loading'}
          status={running ? <StatusLine phase={state.phase} reconnecting={state.reconnecting} startedAt={state.live?.startedAt ?? 0} lastDeltaAt={state.live?.lastDeltaAt ?? null} activities={state.live?.activities ?? []} /> : null}
        >
          {messages.map((message, index) => {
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
          })}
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
              className="gw-textarea"
              aria-label={TEXTS.messageLabel}
              data-testid="assistant_message_input"
              rows={2}
              maxLength={MAX_LENGTH}
              placeholder={TEXTS.placeholder}
              value={draft}
              disabled={state.phase === 'loading' || state.phase === 'loadFailed' || capReached}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
            />
            {running ? (
              <button
                type="button"
                className="gw-btn gw-assistant__send"
                data-testid="assistant_stop_button"
                disabled={state.phase === 'stopping'}
                onClick={() => void stop()}
              >
                <Square aria-hidden="true" />
                {TEXTS.stop}
              </button>
            ) : (
              <button
                type="button"
                className="gw-btn gw-btn--primary gw-assistant__send"
                data-testid="assistant_send_button"
                disabled={draft.trim() === '' || state.phase !== 'idle' || capReached}
                onClick={submit}
              >
                <ArrowUp aria-hidden="true" />
                {TEXTS.send}
              </button>
            )}
          </div>
          {running && <p className="gw-assistant__hint">{TEXTS.working}</p>}
          <p className="gw-assistant__hint">{TEXTS.disclaimer}</p>
          {usage && (
            <p className={spent >= cap * 0.6 && cap > 0 ? 'gw-assistant__usage gw-assistant__usage--high' : 'gw-assistant__usage'}>{usageText(spent, cap)}</p>
          )}
        </footer>
      </section>
    </div>
  );
}

function Transcript({
  loading,
  empty,
  status,
  children,
}: {
  loading: boolean;
  empty: boolean;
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
      {loading && (
        <div className="gw-assistant__loading" role="status">
          <div className="gw-skeleton" />
          <div className="gw-skeleton" />
          <span className="gw-sr-only">{TEXTS.loading}</span>
        </div>
      )}
      {empty && (
        <div className="gw-assistant__empty">
          <Sparkles aria-hidden="true" />
          <h3>{TEXTS.emptyTitle}</h3>
          <p>{TEXTS.emptyBody}</p>
          <p className="gw-muted">{TEXTS.emptyNote}</p>
        </div>
      )}
      {children}
      {status}
    </div>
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
          <button type="button" className="gw-btn gw-btn--primary" data-testid="assistant_confirmation_confirm_button" onClick={() => onDecide('confirm')}>
            {payload.confirm_label}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost" data-testid="assistant_confirmation_cancel_button" onClick={() => onDecide('cancel')}>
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
