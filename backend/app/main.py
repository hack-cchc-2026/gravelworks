"""A read-only placeholder API and same-origin frontend server.

IAP is enforced by Cloud Run. This application does not implement its own
identity boundary and must not be deployed with public invocation enabled.
"""
from pathlib import Path
import os

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse

app = FastAPI(title="GravelWorks placeholder API", docs_url=None, redoc_url=None, openapi_url=None)
FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", Path(__file__).resolve().parents[2] / "frontend" / "dist"))


@app.get("/api/health")
def health() -> dict[str, object]:
    return {"ok": True, "backend": "placeholder", "engine_ready": False}


@app.get("/api/projects")
def list_projects() -> list[object]:
    # There is deliberately no fake persistence or takeoff data.
    return []


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
@app.api_route("/cad/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def unsupported_api(path: str) -> JSONResponse:
    return JSONResponse(
        status_code=501,
        content={"code": "not_implemented", "message": "Placeholder backend: this operation is not available.", "details": {}},
    )


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str) -> FileResponse:
    if path in {"api", "cad"} or any(part.startswith(".") for part in Path(path).parts):
        raise HTTPException(status_code=404)
    root = FRONTEND_DIST.resolve()
    candidate = (root / path).resolve()
    if not candidate.is_relative_to(root):
        raise HTTPException(status_code=404)
    if candidate.is_file():
        return FileResponse(candidate)
    # Missing asset files must not be answered with the SPA's index page.
    if Path(path).suffix:
        raise HTTPException(status_code=404)
    index = root / "index.html"
    if not index.is_file():
        raise HTTPException(status_code=503, detail="Frontend build is unavailable")
    return FileResponse(index)
