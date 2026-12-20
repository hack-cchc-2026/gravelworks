import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import upstream
from app.main import app

BASE = 'https://takeoff-api-abc.a.run.app'


def streamed(status: int, body: object, headers: dict[str, str] | None = None) -> httpx.Response:
    # A real upstream response arrives as a stream, unlike `httpx.Response(json=...)`.
    return httpx.Response(status, headers={'content-type': 'application/json', **(headers or {})},
                          stream=httpx.ByteStream(json.dumps(body).encode()))


@pytest.fixture()
def seen(monkeypatch: pytest.MonkeyPatch):
    calls: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        await request.aread()
        calls.append(request)
        if request.url.path == '/api/health':
            return streamed(200, {'ok': True, 'engine_ready': True}, {'set-cookie': 'x=1', 'x-request-id': 'r1'})
        if request.url.path == '/api/projects' and request.method == 'POST':
            return streamed(201, {'id': 'p1', 'echo': json.loads(request.content)})
        return streamed(404, {'code': 'not_found'})

    monkeypatch.setenv('GW_BACKEND_URL', BASE + '/')
    monkeypatch.setattr(upstream, '_client', httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(upstream, 'tokens', upstream.IdTokens(fetch=lambda audience: f'token-for-{audience}'))
    return calls


def test_api_and_cad_go_to_the_real_backend_with_an_id_token(seen):
    client = TestClient(app)
    health = client.get('/api/health', headers={
        'cookie': 'GCP_IAP_UID=secret', 'authorization': 'Bearer from-browser',
        'x-serverless-authorization': 'Bearer from-iap', 'x-goog-iap-jwt-assertion': 'iap-jwt',
        'x-goog-authenticated-user-email': 'accounts.google.com:ana@example.com'})
    assert health.status_code == 200 and health.json() == {'ok': True, 'engine_ready': True}
    assert 'set-cookie' not in health.headers and health.headers['x-request-id'] == 'r1'
    sent = seen[0]
    assert str(sent.url) == BASE + '/api/health'
    assert sent.headers['authorization'] == f'Bearer token-for-{BASE}'  # never the browser's
    assert 'cookie' not in sent.headers  # the IAP cookie stays here
    # Cloud Run would check IAP's token instead of ours and answer 401.
    assert 'x-serverless-authorization' not in sent.headers
    assert 'x-goog-iap-jwt-assertion' not in sent.headers
    assert sent.headers['x-forwarded-user'] == 'ana@example.com'

    created = client.post('/api/projects?x=1', json={'name': 'Obra'})
    assert created.status_code == 201 and created.json()['echo'] == {'name': 'Obra'}
    assert seen[1].url.query == b'x=1'
    assert client.get('/cad/anything').status_code == 404
    assert seen[2].url.path == '/cad/anything'


def test_frontend_is_still_served_here(seen, tmp_path, monkeypatch):
    (tmp_path / 'index.html').write_text('<html>frontend</html>')
    monkeypatch.setattr('app.main.FRONTEND_DIST', tmp_path)
    assert TestClient(app).get('/projects/p1').text == '<html>frontend</html>'
    assert seen == []


def test_unreachable_backend_or_missing_token_is_a_502(seen, monkeypatch):
    def broken(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError('down')

    monkeypatch.setattr(upstream, '_client', httpx.AsyncClient(transport=httpx.MockTransport(broken)))
    assert TestClient(app).get('/api/health').json()['code'] == 'backend_unavailable'

    def no_metadata(_audience: str) -> str:
        raise httpx.ConnectError('no metadata server')

    monkeypatch.setattr(upstream, 'tokens', upstream.IdTokens(fetch=no_metadata))
    assert TestClient(app).get('/api/health').status_code == 502


def test_without_gw_backend_url_the_placeholder_answers(monkeypatch):
    monkeypatch.delenv('GW_BACKEND_URL', raising=False)
    assert TestClient(app).get('/api/health').json()['backend'] == 'placeholder'


def test_id_tokens_are_cached_until_they_age():
    now = [0.0]
    fetched: list[str] = []
    cache = upstream.IdTokens(fetch=lambda a: fetched.append(a) or f't{len(fetched)}', clock=lambda: now[0])
    assert cache.get(BASE) == 't1' and cache.get(BASE) == 't1'
    now[0] = upstream.TOKEN_SECONDS + 1
    assert cache.get(BASE) == 't2' and fetched == [BASE, BASE]
