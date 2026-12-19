FROM node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 FRONTEND_DIST=/app/frontend/dist
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home app
WORKDIR /app/backend
# BACKEND_SRC=backend: placeholder API in this repo (default).
# BACKEND_SRC=.external/takeoff/backend: the real API, checked out by CI from the private takeoff repo at a
# pinned commit (see infra/README.md, "Backend real"). Its code is built into the image, never committed here.
ARG BACKEND_SRC=backend
COPY ${BACKEND_SRC}/ ./
RUN if [ -f pyproject.toml ]; then pip install -e ".[gcs,postgres]"; else pip install -r requirements.txt; fi \
    && mkdir -p /app/data && chown app /app/data
COPY --from=frontend /src/frontend/dist/ /app/frontend/dist/
ENV GW_DATA_DIR=/app/data SERVE_FRONTEND=1
USER app
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
