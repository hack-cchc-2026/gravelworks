// No free text crosses this boundary: exception messages can contain documents, emails or tokens.
const ERROR_NAMES = new Set(['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError', 'EvalError', 'AggregateError']);
const SESSION_KEY = 'gw.browser-errors.count';
const MAX_REPORTS = 10;
type Frame = { line: number; column: number };

function position(line: number, column: number): Frame[] {
  return [line, column].every(value => Number.isInteger(value) && value > 0 && value <= 10_000_000)
    ? [{ line, column }] : [];
}

function frames(error: unknown): Frame[] {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return [];
  // Skip the message entirely. Keep only numeric positions, never URLs or function names.
  return error.stack.split('\n').slice(1, 21).flatMap(line => {
    const match = /:(\d+):(\d+)\)?\s*$/.exec(line);
    return match ? position(Number(match[1]), Number(match[2])) : [];
  }).slice(0, 10);
}

export function listenForBrowserErrors(): () => void {
  let count = 0;
  try {
    const saved = Number(sessionStorage.getItem(SESSION_KEY));
    if (Number.isInteger(saved) && saved > 0) count = saved;
  } catch { /* Storage may be disabled; the in-memory cap still applies. */ }

  const report = (kind: 'error' | 'unhandledrejection', error: unknown, fallback: Frame[] = []) => {
    if (count >= MAX_REPORTS) return;
    count++;
    try { sessionStorage.setItem(SESSION_KEY, String(count)); } catch { /* Best effort. */ }
    try {
      const name = error instanceof Error && ERROR_NAMES.has(error.name) ? error.name : 'Error';
      const trace = frames(error);
      void fetch('/api/browser-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        redirect: 'error',
        keepalive: true,
        body: JSON.stringify({ kind, name, frames: trace.length ? trace : fallback }),
      }).catch(() => {}); // A failed report must never trigger another unhandled rejection.
    } catch { /* Reporting cannot interrupt the application, even for hostile rejection objects. */ }
  };
  const onError = (event: ErrorEvent) => {
    if (!(event instanceof ErrorEvent)) return; // Resource load events are not window.onerror errors.
    report('error', event.error, position(event.lineno, event.colno));
  };
  const onRejection = (event: PromiseRejectionEvent) => { report('unhandledrejection', event.reason); };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
