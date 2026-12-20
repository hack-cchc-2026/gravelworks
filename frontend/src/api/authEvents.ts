/**
 * Problems of access that no single screen can fix, announced by the HTTP client and handled once by the Shell
 * (`app/AccessGate.tsx`):
 * - `unauthenticated` (401): the session expired; reloading the page makes IAP ask for the account again.
 * - `not_a_member` (403): the person is not a member of the company the request named (or of any).
 * A 403 `role_required` is not here: it belongs to the action that was refused and shows next to it.
 */
export type AuthProblem = 'unauthenticated' | 'not_a_member';

type Listener = (problem: AuthProblem) => void;

const listeners = new Set<Listener>();

export function onAuthProblem(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitAuthProblem(problem: AuthProblem): void {
  for (const listener of [...listeners]) listener(problem);
}

/** Reloading lets IAP ask for the Google account again. An object so a test can replace it. */
export const reloadPage = { run: () => window.location.reload() };
