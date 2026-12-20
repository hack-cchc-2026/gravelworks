"""A read-only placeholder API and same-origin frontend server.

With GW_BACKEND_URL set, /api and /cad go to the real takeoff API instead (see app/upstream.py),
except browser error reports, which are always handled locally.

IAP is enforced by Cloud Run. This application does not implement its own
identity boundary and must not be deployed with public invocation enabled.
"""
from pathlib import Path
import os

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

from app import browser_errors, upstream

app = FastAPI(title="GravelWorks placeholder API", docs_url=None, redoc_url=None, openapi_url=None)
METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
app.include_router(browser_errors.router)


@app.middleware("http")
async def real_backend(request: Request, call_next):  # type: ignore[no-untyped-def]
    base = upstream.backend_url()
    parts = request.url.path.split("/", 2)
    if (request.url.path != browser_errors.PATH and base and len(parts) > 1
            and parts[1] in {"api", "cad"} and request.method in METHODS):
        return await upstream.forward(request, base)
    return await call_next(request)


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
