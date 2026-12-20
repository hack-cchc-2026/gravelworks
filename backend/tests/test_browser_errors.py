import json

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
PAYLOAD = {"kind": "error", "name": "TypeError", "frames": [{"line": 12, "column": 34}]}


@pytest.mark.parametrize("upstream", ["", "https://unreachable.invalid"])
@pytest.mark.parametrize("kind", ["error", "unhandledrejection"])
def test_one_json_line_locally_even_with_upstream(upstream, kind, monkeypatch, capsys):
    monkeypatch.setenv("GW_BACKEND_URL", upstream)
    monkeypatch.setenv("K_SERVICE", "frontend-dev")
    monkeypatch.setenv("K_REVISION", "revision-test")
    assert client.post("/api/browser-errors", json={**PAYLOAD, "kind": kind}).status_code == 204
    lines = capsys.readouterr().out.splitlines()
    assert len(lines) == 1
    entry = json.loads(lines[0])
    assert entry["severity"] == "ERROR"
    assert entry["@type"] == "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent"
    assert entry["message"] == f"TypeError: Browser {kind}\n    at browser.js:12:34"
    assert entry["serviceContext"] == {"service": "frontend-dev", "version": "revision-test"}


def test_no_trace_still_has_reported_error_type(monkeypatch, capsys):
    monkeypatch.delenv("K_SERVICE", raising=False)
    monkeypatch.delenv("K_REVISION", raising=False)
    assert client.post("/api/browser-errors", json={**PAYLOAD, "frames": []}).status_code == 204
    entry = json.loads(capsys.readouterr().out)
    assert entry["message"] == "TypeError: Browser error"
    assert entry["serviceContext"]["service"] == "gravelworks-frontend"


@pytest.mark.parametrize("payload", [
    None, [], {}, {**PAYLOAD, "name": []}, {**PAYLOAD, "kind": {}},
    {**PAYLOAD, "message": "private@example.invalid Bearer private-token"},
    {**PAYLOAD, "name": "private@example.invalid"},
    {**PAYLOAD, "frames": [{"line": True, "column": 3}]},
    {**PAYLOAD, "frames": [{"line": 0, "column": 3}]},
    {**PAYLOAD, "frames": [{"line": 10_000_001, "column": 3}]},
    {**PAYLOAD, "frames": [{"line": "private-token", "column": 3}]},
    {**PAYLOAD, "frames": [{"line": 1, "column": 2, "url": "/?token=private"}]},
    {**PAYLOAD, "frames": [{}]}, {**PAYLOAD, "frames": [None]},
    {**PAYLOAD, "frames": PAYLOAD["frames"] * 11},
])
def test_rejects_untrusted_fields_without_logging(payload, capsys):
    response = client.post("/api/browser-errors", content=json.dumps(payload), headers={"content-type": "application/json"})
    assert response.status_code == 400
    assert response.content == b""
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize("body,status", [
    (b"{", 400), (b"\xff", 400), (b"x" * 4097, 413),
    (b"[" * 1100 + b"]" * 1100, 400),
])
def test_invalid_or_oversized_body(body, status, capsys):
    assert client.post("/api/browser-errors", content=body, headers={"content-type": "application/json"}).status_code == status
    assert capsys.readouterr().out == ""


def test_requires_json(capsys):
    assert client.post("/api/browser-errors", content="private").status_code == 415
    assert capsys.readouterr().out == ""


def test_bounds_stream_without_content_length(capsys):
    response = client.post("/api/browser-errors", content=iter([b" " * 2000] * 3),
                           headers={"content-type": "application/json"})
    assert "content-length" not in response.request.headers
    assert response.status_code == 413
    assert capsys.readouterr().out == ""
