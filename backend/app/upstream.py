"""Forwarding of /api and /cad to the real takeoff API (a separate Cloud Run service).

When GW_BACKEND_URL is set, this server stays the browser's only origin: IAP authenticates the
person here, and each request is forwarded to the upstream service with a Google ID token of this
service's runtime account. The upstream service is private and lets only that account invoke it,
so no CORS and no second login are needed. With GW_BACKEND_URL empty, nothing changes.
"""
from __future__ import annotations

import os
import threading
import time
from collections.abc import AsyncIterator, Callable

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

METADATA_IDENTITY = (
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity"
)
# Hop-by-hop headers (RFC 9110 §7.6.1) and those this hop rewrites.
DROP_REQUEST = {
    "host", "connection", "keep-alive", "proxy-authorization", "te", "trailer", "transfer-encoding",
    "upgrade", "authorization", "cookie", "content-length",
    # IAP adds its own token for this service here; Cloud Run prefers it over Authorization,
    # so forwarding it makes the private API reject every proxied request with 401.
    "x-serverless-authorization", "x-goog-iap-jwt-assertion",
}
DROP_RESPONSE = {
    "connection", "keep-alive", "proxy-authenticate", "te", "trailer", "transfer-encoding", "upgrade",
    "set-cookie", "server", "date",
}
IAP_EMAIL = "x-goog-authenticated-user-email"
TOKEN_SECONDS = 45 * 60  # Google ID tokens last one hour


def backend_url() -> str:
    return os.environ.get("GW_BACKEND_URL", "").strip().rstrip("/")


class IdTokens:
    """ID tokens from the metadata server, cached per audience. `fetch` is injected in tests."""

    def __init__(self, fetch: Callable[[str], str] | None = None, clock: Callable[[], float] = time.monotonic):
        self._fetch = fetch or self._from_metadata
        self._clock = clock
        self._cache: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _from_metadata(audience: str) -> str:
        response = httpx.get(METADATA_IDENTITY, params={"audience": audience, "format": "full"},
                             headers={"Metadata-Flavor": "Google"}, timeout=5.0)
        response.raise_for_status()
        return response.text.strip()

    def get(self, audience: str) -> str:
        with self._lock:
            cached = self._cache.get(audience)
            if cached and cached[1] > self._clock():
                return cached[0]
        token = self._fetch(audience)
        with self._lock:
            self._cache[audience] = (token, self._clock() + TOKEN_SECONDS)
        return token


tokens = IdTokens()
_client: httpx.AsyncClient | None = None


def client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        # Long timeouts: the assistant streams server-sent events for minutes, and plan uploads are large.
        _client = httpx.AsyncClient(timeout=httpx.Timeout(900.0, connect=10.0), follow_redirects=False)
    return _client


def _unavailable() -> JSONResponse:
    return JSONResponse(status_code=502, content={
        "code": "backend_unavailable", "message": "The takeoff API is not reachable.", "details": {}})


async def forward(request: Request, base: str) -> StreamingResponse | JSONResponse:
    headers = {k: v for k, v in request.headers.items() if k.lower() not in DROP_REQUEST}
    email = request.headers.get(IAP_EMAIL)
    if email:  # who is using the app, as IAP saw it; the upstream service may log it
        headers["x-forwarded-user"] = email.removeprefix("accounts.google.com:")
    headers["x-forwarded-host"] = request.headers.get("host", "")
    headers["x-forwarded-proto"] = request.url.scheme
    try:
        headers["authorization"] = f"Bearer {tokens.get(base)}"
    except Exception:  # metadata server missing (not on Cloud Run) or refusing
        return _unavailable()
    upstream = client().build_request(
        request.method, base + request.url.path, params=request.url.query.encode(),
        headers=headers, content=request.stream())
    try:
        response = await client().send(upstream, stream=True)
    except httpx.HTTPError:
        return _unavailable()

    async def body() -> AsyncIterator[bytes]:
        async for chunk in response.aiter_raw():
            yield chunk

    out_headers = {k: v for k, v in response.headers.items() if k.lower() not in DROP_RESPONSE}
    return StreamingResponse(body(), status_code=response.status_code, headers=out_headers,
                             background=BackgroundTask(response.aclose))
