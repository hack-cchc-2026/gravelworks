"""Privacy-safe browser diagnostics, handled here even when the upstream API is down."""
import json
import os

from fastapi import APIRouter, Request, Response

router = APIRouter()
PATH = "/api/browser-errors"
MAX_BYTES = 4096
ERROR_NAMES = {"Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError", "URIError", "EvalError", "AggregateError"}
KINDS = {"error", "unhandledrejection"}


@router.post(PATH)
async def report_browser_error(request: Request) -> Response:
    # Bound the streamed body too: Content-Length is optional and untrusted.
    if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return Response(status_code=415)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BYTES:
            return Response(status_code=413)
        body.extend(chunk)
    try:
        data = json.loads(body)
        if not isinstance(data, dict) or set(data) != {"kind", "name", "frames"}:
            raise ValueError
        if data["kind"] not in KINDS or data["name"] not in ERROR_NAMES:
            raise ValueError
        frames = data["frames"]
        if not isinstance(frames, list) or len(frames) > 10:
            raise ValueError
        for frame in frames:
            if not isinstance(frame, dict) or set(frame) != {"line", "column"}:
                raise ValueError
            if any(type(value) is not int or not 0 < value <= 10_000_000 for value in frame.values()):
                raise ValueError
    except (ValueError, TypeError, UnicodeDecodeError, RecursionError):
        # Never echo invalid input or put it in logs (including validation errors).
        return Response(status_code=400)

    message = f'{data["name"]}: Browser {data["kind"]}'
    for frame in frames:
        message += f'\n    at browser.js:{frame["line"]}:{frame["column"]}'
    entry = {
        "severity": "ERROR",
        "@type": "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent",
        "message": message,
        "serviceContext": {
            "service": os.environ.get("K_SERVICE") or "gravelworks-frontend",
            "version": os.environ.get("K_REVISION") or "unknown",
        },
    }
    print(json.dumps(entry), flush=True)
    return Response(status_code=204)
