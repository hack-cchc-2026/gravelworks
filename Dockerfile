# Both arguments must be trusted images pinned by digest. The private backend
# image must serve /app/frontend/dist and contain the API, quantity engine,
# PostgreSQL/GCS dependencies and Poppler. No private source enters this repo.
ARG NODE_IMAGE
ARG BACKEND_IMAGE
FROM ${NODE_IMAGE} AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM ${BACKEND_IMAGE}
COPY --from=frontend /src/frontend/dist/ /app/frontend/dist/
