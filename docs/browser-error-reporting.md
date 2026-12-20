# Browser error reporting (INI-112)

Plan followed:
1. Locate the same-origin BFF and read the existing JSON logging pattern.
2. Capture browser errors with a session budget and a strict privacy boundary.
3. Handle reports locally in the BFF and emit one Error Reporting JSON record.
4. Test both boundaries and run the repository QA without adding dependencies.

`frontend/src/app/browserErrors.ts` listens to the window `error` event (the event used by
`window.onerror`) and `unhandledrejection`, before application startup. It attempts at most
10 reports per tab session, shared between both events. `sessionStorage` preserves the counter
across reloads; when storage is unavailable the limit applies to the current page lifetime.
Attempts count even if the request fails. Delivery is best effort, without retries, and failures
are swallowed to avoid recursive reports. Cleanup removes both listeners.

The browser sends `POST /api/browser-errors` with `application/json` and only:

```json
{"kind":"error","name":"TypeError","frames":[{"line":12,"column":34}]}
```

`kind` is `error` or `unhandledrejection`; `name` is a built-in error type or `Error`.
Frames contain up to 10 positive integer positions (at most 10,000,000). Messages, rejection
strings/objects, function names, filenames, page addresses, query strings, fragments, emails
and tokens are never copied into the payload. The BFF independently validates the same
allowlist and rejects extra fields. It bounds the streamed body to 4096 bytes and returns
empty responses: 204 accepted, 400 invalid data, 413 oversized body, 415 unsupported media type.
No dependencies were added.

The FastAPI BFF in `backend/app/main.py` handles this path before forwarding other `/api`
requests. Thus reporting does not depend on the private takeoff API being available. The
endpoint uses the existing Cloud Run/IAP boundary; it adds no CORS or identity fields.
An accepted report writes exactly one JSON line to stdout with `severity: ERROR`, the
`ReportedErrorEvent` type, a generated message/stack, and service/revision from `K_SERVICE`
and `K_REVISION`. Without Cloud Run metadata it uses `gravelworks-frontend` / `unknown`.

Privacy deliberately limits diagnosis: stack locations use the synthetic filename `browser.js`.
Different source files with the same positions can group together, and original exception
messages and function names cannot be recovered from these reports. No source maps are added.
There is no server-side per-user rate limiter; the browser session budget is a best-effort cap.

Tests: `frontend/src/app/browserErrors.test.ts` and `backend/tests/test_browser_errors.py`.
Run frontend QA with `scripts/qa.sh completo` and BFF tests with `python -m pytest -q` from
`backend/`, using an existing environment with the repository test dependencies.

Cloud verification is pending: dev is down. Once restored, provoke an uncaught `TypeError`
and an unhandled rejected promise in dev, check the 204 responses and JSON ERROR entries,
then confirm grouping in Error Reporting. This has **not** been verified in dev or on screen.
The shared frontend inventory is in the backend repository and was left read-only; the
orchestrator can register the new `src/app/browserErrors.ts` module there during integration.

Local validation (2026-12-20):
- BFF: 33 tests passed (26 new), using the existing `venv-backend` Python environment.
- Browser reporting: 9 tests passed; typecheck, lint and production build passed.
- Full `scripts/qa.sh completo`: 297 suites passed, one skipped, one failed;
  3509 tests passed and 24 skipped. The existing `vite/localPack.test.ts` suite failed
  because the sandbox denied its localhost listener (`listen EPERM 127.0.0.1`).
  An attempt to rerun outside the sandbox was rejected with `approval request failed`.
  The full run included the original 8 reporting tests; the final targeted run passed all 9.
- Existing lint warnings (9) and the build's large-chunk warning remain.
