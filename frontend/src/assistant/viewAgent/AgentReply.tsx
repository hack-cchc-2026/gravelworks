import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Markdown } from '../markdown';
import { TEXTS } from '../texts';
import { currentViewContext } from './registry';
import type { ActionState, ThreadEntry } from './useAgentThread';
import type { AgentAction } from './types';

type Props = {
  entry: ThreadEntry;
  /** Another question of the view goes to the box of the message. */
  onSuggest: (text: string) => void;
  onAction: (index: number, state: ActionState | null) => void;
  /** After a link or a dialog: on a narrow screen the panel covers the page, so it closes. */
  onLeave: () => void;
};

/** The answer to one question of the view: the text, then what the person can do about it. */
export function AgentReply({ entry, onSuggest, onAction, onLeave }: Props) {
  const { reply } = entry;

  if (reply.kind === 'unavailable') {
    return (
      <div className="gw-assistant__reply gw-assistant__reply--local" data-testid="agent_unavailable">
        <p>{reply.hasView ? TEXTS.unavailable : TEXTS.noViewQuestions}</p>
        {reply.hasView && (
          <ul className="gw-assistant__suggestions" aria-label={TEXTS.suggestions}>
            {reply.labels.map((label) => (
              <li key={label}>
                <button type="button" className="gw-assistant__suggestion" onClick={() => onSuggest(label)}>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const { answer } = reply;
  return (
    <div className="gw-assistant__reply gw-assistant__reply--local" data-testid="agent_answer">
      <Markdown text={answer.text} />
      {answer.actions && answer.actions.length > 0 && (
        <ul className="gw-assistant__actions-list" aria-label="Acciones">
          {answer.actions.map((action, index) => (
            <li key={`${action.kind}-${action.label}-${index}`}>
              <ActionItem action={action} state={entry.actions[index]} onState={(state) => onAction(index, state)} onLeave={onLeave} />
            </li>
          ))}
        </ul>
      )}
      <p className="gw-assistant__caption">{TEXTS.localCaption}</p>
    </div>
  );
}

function ActionItem({ action, state, onState, onLeave }: { action: AgentAction; state: ActionState | undefined; onState: (state: ActionState | null) => void; onLeave: () => void }) {
  if (action.kind === 'link') {
    return (
      <Link to={action.to} className="gw-btn gw-btn--sm" onClick={onLeave}>
        {action.label}
      </Link>
    );
  }

  if (action.kind === 'open') {
    return (
      <button
        type="button"
        className="gw-btn gw-btn--sm"
        onClick={() => {
          currentViewContext()?.commands?.[action.command]?.();
          onLeave();
        }}
      >
        {action.label}
      </button>
    );
  }

  if (state === 'done') {
    return (
      <div className="gw-assistant__resolved gw-assistant__resolved--confirmed">
        <CircleCheck aria-hidden="true" />
        <p>{action.done}</p>
      </div>
    );
  }
  if (state === 'cancelled') {
    return (
      <div className="gw-assistant__resolved">
        <CircleX aria-hidden="true" />
        <p>{TEXTS.cancelled}</p>
      </div>
    );
  }
  if (state === 'confirming') {
    return (
      <div className="gw-assistant__card" role="group" aria-label={action.label}>
        <p className="gw-assistant__card-label">
          <TriangleAlert aria-hidden="true" />
          {action.label}
        </p>
        <p>{action.question}</p>
        <div className="gw-assistant__card-actions">
          <button
            type="button"
            className="gw-btn gw-btn--primary gw-btn--sm"
            onClick={() => {
              action.run();
              onState('done');
            }}
          >
            {action.confirmLabel}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost gw-btn--sm" onClick={() => onState('cancelled')}>
            {TEXTS.cancel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" className="gw-btn gw-btn--sm" onClick={() => onState('confirming')}>
      {action.label}
    </button>
  );
}
