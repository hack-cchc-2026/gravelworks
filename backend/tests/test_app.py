from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_placeholder_api_does_not_claim_a_working_engine_or_persist_data():
    response = client.get('/api/health')
    assert response.status_code == 200
    assert response.json() == {'ok': True, 'backend': 'placeholder', 'engine_ready': False}
    assert client.get('/api/projects').json() == []
    unsupported = client.post('/api/projects', json={'name': 'Example'})
    assert unsupported.status_code == 501
    assert unsupported.json()['code'] == 'not_implemented'
    assert client.get('/api/projects').json() == []


def test_frontend_and_api_share_origin_without_returning_html_for_api(tmp_path: Path):
    (tmp_path / 'index.html').write_text('<html>frontend</html>')
    (tmp_path / 'assets').mkdir()
    (tmp_path / 'assets' / 'app.js').write_text('console.log("ok")')
    with patch('app.main.FRONTEND_DIST', tmp_path):
        assert client.get('/').text == '<html>frontend</html>'
        assert client.get('/projects/example').text == '<html>frontend</html>'
        assert client.get('/assets/app.js').status_code == 200
        assert client.get('/assets/missing.js').status_code == 404
        assert client.get('/api/missing').status_code == 501
        assert client.get('/cad/missing').status_code == 501
        assert client.get('/.env').status_code == 404
