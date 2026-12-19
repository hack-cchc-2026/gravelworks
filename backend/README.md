# API temporal

Este servidor FastAPI es un **placeholder de solo lectura** para integrar y probar el despliegue de la aplicación. Sirve el frontend compilado en `/` y responde en el mismo origen:

- `GET /api/health`: estado del placeholder y `engine_ready: false`.
- `GET /api/projects`: lista vacía.
- Otras operaciones `/api/*` y `/cad/*`: `501 not_implemented`.

No crea proyectos, no conserva datos, no procesa planos ni utiliza PostgreSQL, Cloud Storage o el motor de cantidades. La API real debe reemplazarlo antes de usar la aplicación con datos reales. IAP se aplica en Cloud Run; este proceso no implementa autenticación por sí mismo y no se debe exponer públicamente.

Para probarlo localmente, desde `backend/`:

```sh
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest -q tests
uvicorn app.main:app --reload
```

Compilar el frontend con `npm ci && npm run build` en `frontend/` para que FastAPI sirva sus archivos en `http://localhost:8000`. En desarrollo también puede ejecutarse Vite por separado; su proxy envía `/api` al backend.

## API real en otro servicio

Si la variable `GW_BACKEND_URL` tiene un valor, por ejemplo `https://….run.app`, este servidor deja de responder `/api/*` y `/cad/*` con el placeholder y los reenvía a esa URL (ver `app/upstream.py`). Sigue sirviendo el frontend en el mismo origen.

- El servicio de la API real es privado: solo lo puede invocar la cuenta de servicio de este despliegue (`gravelworks-run@…`).
- Cada petición sale con un ID token de Google de esa cuenta, que se pide al servidor de metadatos de Cloud Run.
- La cookie de IAP y el encabezado `Authorization` del navegador no salen de aquí. El correo que IAP autenticó viaja como `X-Forwarded-User`.
- Si la API real no responde, la respuesta es `502 backend_unavailable`.

En Terraform, el valor se define con la variable `takeoff_backend_url`, que por defecto está vacía.
