# Correr GravelWorks en local

Hay dos formas. Usa la primera si solo tocas el frontend. Usa la segunda para probar el flujo punta a punta (proyecto, subida de ZIP, cubicación) con backend real.

## 1. Solo frontend, con datos de ejemplo (mock)

Requisitos: Node.js 22.

```bash
cd frontend
npm ci
npm run dev:mock
```

Abre http://localhost:5173 y entra a **Sede vecinal Pudahuel**. El modo mock no necesita credenciales y las mediciones se pierden al recargar.

Para las pruebas del frontend:

```bash
cd frontend
npm run typecheck
npm test
```

## 2. Flujo completo: frontend + gateway + Takeoff

El frontend de GravelWorks habla con `/api` en el puerto 8000. Ese gateway (`backend/app`) reenvía las llamadas a la API de cubicación (Takeoff) en el puerto 8001. El arranque de los tres servicios está en la carpeta hermana `local-integration/`, que no forma parte de este repositorio.

Requisitos: Python 3.12+, Node.js, Poppler (`pdfinfo` y `pdftoppm`), curl. Los puertos 5173, 8000 y 8001 deben estar libres.

```bash
cd ../local-integration
bash start.sh            # modo fixture: cubicación de ejemplo, sin modelo
```

Servicios que quedan arriba:

| Servicio | URL | Qué es |
| --- | --- | --- |
| Frontend (Vite) | http://127.0.0.1:5173 | Esta aplicación |
| Gateway | http://127.0.0.1:8000/api/health | Lo que llama el frontend |
| Takeoff | http://127.0.0.1:8001/docs | API de cubicación |

Detén todo con Ctrl+C en la terminal donde corre `start.sh`.

Notas:

- Los datos quedan en `local-integration/data/` (o `integration-data/` con `GW_LOCAL_INTEGRATION=1`).
- Para usar los worktrees en vez de los repos principales: `GW_LOCAL_INTEGRATION=1 bash start.sh`.
- El modo `openai` (`bash start.sh openai`) llama a un modelo real con `OPENAI_API_KEY` de `local-integration/.env`. Cuesta dinero y envía los planos seleccionados a OpenAI. No lo uses con planos privados sin autorización.
- El gateway de local-integration reemplaza el token de identidad por uno ficticio. Es solo para desarrollo en loopback; no lo expongas a una red.

### Prueba de integración del frontend

Con los servicios arriba:

```bash
cd frontend
VITE_LIVE_API=http://127.0.0.1:8000 VITE_LIVE_FIXTURE_CUBICACION=1 \
  npx --yes --package=node@22.22.2 -c 'node node_modules/vitest/vitest.mjs run src/api/live.test.ts'
```

Esta prueba crea proyectos en la base local. Su caso de cubicación supone que el fixture termina de inmediato y puede fallar con `running`; en ese caso revisa la revisión o vuelve a correr la prueba.

## Problemas conocidos

- Si el puerto 8000 o 5173 está ocupado, `start.sh` falla o se conecta a otro proceso. Revisa con `lsof -nP -iTCP:8000 -sTCP:LISTEN`.
- Una revisión de cubicación puede quedar en `running` si el proceso que la ejecutaba se detuvo. Reinicia los servicios para que el latido se detenga y la revisión pase a `runner_lost`, o crea una nueva.
- El ZIP de paquete se procesa en el backend: el endpoint de subida directa (`/api/projects/{id}/uploads`) solo acepta PDF, JPG y PNG. Usa `POST /api/projects/{id}/study/archives:prepare` (o la pantalla «Subir planos») para el ZIP.
