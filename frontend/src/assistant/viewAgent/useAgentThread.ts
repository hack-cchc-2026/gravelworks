import { useCallback, useRef, useState } from 'react';
import type { AgentAnswer } from './types';

/** Where an action of an answer is: untouched, waiting for the person to confirm a change, done or cancelled. */
export type ActionState = 'confirming' | 'done' | 'cancelled';

export type ThreadReply =
  | { kind: 'answer'; answer: AgentAnswer }
  /** Not a question of the view and no model behind: it says so and offers `labels`. */
  | { kind: 'unavailable'; labels: readonly string[]; hasView: boolean };

/** One question of the person and the answer computed from the data. Kept in the panel, never sent to the backend. */
export type ThreadEntry = {
  id: string;
  /** How many messages of the backend conversation there were when it was asked: it is drawn after them. */
  anchor: number;
  user: string;
  reply: ThreadReply;
  actions: Readonly<Record<number, ActionState>>;
};

export type AgentThread = {
  entries: readonly ThreadEntry[];
  add: (user: string, reply: ThreadReply, anchor: number) => void;
  setAction: (entryId: string, index: number, state: ActionState | null) => void;
  clear: () => void;
};

/**
 * The questions answered from the data. They belong to the view: opening another view starts a new thread, because an
 * answer about Cotizaciones says nothing in Gestión.
 */
export function useAgentThread(viewKey: string | null): AgentThread {
  const [entries, setEntries] = useState<readonly ThreadEntry[]>([]);
  const [seenView, setSeenView] = useState(viewKey);
  const counter = useRef(0);
  if (seenView !== viewKey) {
    setSeenView(viewKey);
    setEntries([]);
  }

  const add = useCallback((user: string, reply: ThreadReply, anchor: number) => {
    counter.current += 1;
    const id = `local-${counter.current}`;
    setEntries((current) => [...current, { id, anchor, user, reply, actions: {} }]);
  }, []);

  const setAction = useCallback((entryId: string, index: number, state: ActionState | null) => {
    setEntries((current) =>
      current.map((entry) => {
        if (entry.id !== entryId) return entry;
        const actions = { ...entry.actions };
        if (state === null) delete actions[index];
        else actions[index] = state;
        return { ...entry, actions };
      }),
    );
  }, []);

  const clear = useCallback(() => setEntries([]), []);

  return { entries, add, setAction, clear };
}
