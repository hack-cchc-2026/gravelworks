# API de takeoff en gravelworks-dev y gravelworks-prod — runbook para el owner de GCP

Para: Joaquín (owner de los proyectos `gravelworks-dev` y `gravelworks-prod`).
De: Matías. Fecha: 2026-12-19.

## Qué se pide y por qué

El repo privado `maramir6/gravelworks-takeoff` tiene la API real (motor de cubicación, PDF, asistente). Queremos que su CI/CD la despliegue sola en nuestros dos proyectos, sin claves de cuenta de servicio y sin tocar el servicio del frontend:

```
Navegador ──IAP──> Cloud Run «gravelworks» (este repo: frontend + proxy /api, PR #134)
                        │  ID token de gravelworks-run
                        v
                   Cloud Run «gravelworks-takeoff-api» (privado, sin IAP; lo despliega takeoff)
                        ├─ Cloud SQL (mismo secreto gravelworks-database-url)
                        ├─ bucket gravelworks-files (subida directa con URL firmada)
                        └─ secretos del asistente (Anthropic u OpenAI)
```

Todo está en Terraform (`infra/modules/gravelworks/takeoff.tf`) detrás de `enable_takeoff`, que viene en `false`: **mientras no lo actives, el plan no cambia nada**.

Con `enable_takeoff = true`, Terraform crea en cada proyecto:

| Recurso | Para qué | Permisos |
|---|---|---|
| Proveedor OIDC `takeoff` en el pool `gravelworks-github` | Que GitHub Actions de takeoff obtenga credenciales temporales | Solo acepta el repo de takeoff por ID numérico, su dueño, la rama del entorno (`dev` o `main`), el archivo `deploy-gcp.yml` y eventos `push`/`workflow_dispatch` |
| Cuenta `gw-takeoff-deploy` | Identidad del CD de takeoff | `artifactregistry.writer` solo en su repositorio, `run.developer` solo en `gravelworks-takeoff-api`, `serviceAccountUser` solo sobre `gw-takeoff-run`. Sin IAM, sin estado, sin secretos, sin el servicio `gravelworks` |
| Artifact Registry `gravelworks-takeoff` | Imágenes de la API | |
| Cuenta `gw-takeoff-run` | Identidad de ejecución de la API | `storage.objectUser` en el bucket de archivos, Token Creator sobre sí misma (firmar URLs), `cloudsql.client` y lectura de los secretos que ya usa la app |
| Cloud Run `gravelworks-takeoff-api` | La API | Nace con la imagen de ejemplo de Google; luego el CD solo cambia la imagen. Único invocador: `gravelworks-run` |
| `GW_BACKEND_URL` en `gravelworks` | Que el proxy del PR #134 reenvíe `/api` y `/cad` | Toma sola la URL del servicio nuevo |

`scripts/ci/check-terraform-plan.py` sigue exigiendo IAP en todo Cloud Run, salvo en `gravelworks-takeoff-api` (por nombre), y sigue rechazando cualquier grant a `allUsers`/`allAuthenticatedUsers`.

### Valores fijos del repo de takeoff

| Campo | Valor |
|---|---|
| `takeoff_github_repository_id` | `1499579713` |
| `takeoff_github_owner_id` | `17615786` |
| `takeoff_github_workflow_ref` en dev | `maramir6/gravelworks-takeoff/.github/workflows/deploy-gcp.yml@refs/heads/dev` |
| `takeoff_github_workflow_ref` en prod | `maramir6/gravelworks-takeoff/.github/workflows/deploy-gcp.yml@refs/heads/main` |

Son identificadores públicos de GitHub, no secretos. Verificables con `gh api repos/maramir6/gravelworks-takeoff -q '.id,.owner.id'`.

## 0. Antes de empezar

1. Revisar e integrar el PR #134 (proxy) y este PR en `dev`. Este PR va apilado sobre el #134.
2. El servicio `gravelworks` tiene que estar corriendo una imagen que ya incluya el proxy del #134; si no, `GW_BACKEND_URL` no tiene efecto.
3. La cuenta de base de datos de `gravelworks-database-url` necesita permisos de esquema: la API de takeoff corre sus migraciones al arrancar.
4. Tener a mano `gcloud` autenticado con tu cuenta de owner y `terraform` 1.5.7.

## 1. Dev (`gravelworks-dev`)

### Opción A — por el CI de Terraform (recomendada)

Agregar estas claves al JSON de la variable de Actions `GCP_TF_APP_CONFIG` de este repo (Settings → Secrets and variables → Actions → Variables). No toques el resto del JSON:

```json
"enable_takeoff": true,
"takeoff_github_repository_id": "1499579713",
"takeoff_github_owner_id": "17615786",
"takeoff_github_workflow_ref": "maramir6/gravelworks-takeoff/.github/workflows/deploy-gcp.yml@refs/heads/dev",
"takeoff_assistant_backend": "anthropic"
```

`takeoff_assistant_backend` puede ser `openai` solo si `enable_openai` ya es `true`. `scripts/ci/validate-tfvars.py` rechaza IDs no numéricos, el ID de este mismo repo o un workflow de otra rama.

Luego correr el workflow `terraform` en `dev` (`gh workflow run terraform.yml --ref dev -R hack-cchc-2026/gravelworks`) o esperar al próximo push. Con `GCP_TF_AUTO_APPLY = true` aplica después de las pruebas. **Revisa el plan en el log antes de dejarlo seguir**: deben aparecer solo creaciones (unos 15 recursos `takeoff*`) y un `update in-place` en `google_cloud_run_v2_service.app[0]` por el `GW_BACKEND_URL` nuevo.

### Opción B — a mano, con tu cuenta

```sh
git switch dev && git pull
cd infra/terraform
terraform init -backend-config="bucket=BUCKET_PRIVADO_DE_ESTADO_DEV"
# agrega las 5 claves de arriba a tu dev.tfvars local (formato HCL: enable_takeoff = true, etc.)
terraform plan -var-file=dev.tfvars -out=/tmp/takeoff-dev.plan
terraform show -json /tmp/takeoff-dev.plan > /tmp/takeoff-dev.json
python3 ../../scripts/ci/check-terraform-plan.py /tmp/takeoff-dev.json   # debe salir sin error
terraform apply /tmp/takeoff-dev.plan
rm -f /tmp/takeoff-dev.plan /tmp/takeoff-dev.json
```

Si aplicas a mano, actualiza también `GCP_TF_APP_CONFIG` con las mismas claves para que el CI de Terraform no lo revierta en el próximo apply.

### Salidas que necesito

```sh
terraform -chdir=infra/terraform output takeoff_workload_identity_provider
terraform -chdir=infra/terraform output takeoff_deployer_service_account
terraform -chdir=infra/terraform output takeoff_artifact_repository
terraform -chdir=infra/terraform output takeoff_service_url
```

O sin Terraform:

```sh
P=gravelworks-dev
gcloud iam workload-identity-pools providers describe takeoff --project=$P --location=global --workload-identity-pool=gravelworks-github --format='value(name)'
gcloud run services describe gravelworks-takeoff-api --project=$P --region=us-central1 --format='value(status.url)'
```

Mándamelas (son identificadores, no secretos). Yo las cargo en el entorno `gravelworks-dev` del repo de takeoff.

## 1b. Activación opcional de cubicación en lote (Job)

Por defecto **apagada**: `enable_takeoff_cubicacion_job=false`, la API recibe
`GW_CUBICACION_RUNNER=disabled` (nunca responde fixtures en la nube).
Primero despliega y verifica la API con la versión integrada de cubicación. Para habilitar el lote
en dev, el owner revisa el plan y añade al config de Terraform:

- `enable_takeoff_cubicacion_job: true`, con `enable_takeoff: true` y `enable_database: true`.
- `takeoff_image`: el digest **existente** de esa API, obtenido del CD de takeoff,
- Modelo propio del Job (opcional): `takeoff_cubicacion_job_openai_model` y sus tres tarifas
  `takeoff_cubicacion_job_openai_price_input|output|cached_input` (USD por millón de tokens, verificadas en la
  página de precios del proveedor). Con eso solo el Job corre otro modelo; la API y el copiloto siguen con
  `takeoff_openai_model` y sus tarifas. Sin el modelo del Job, el Job usa el de la API. Ejemplo de dev:
  `"takeoff_cubicacion_job_openai_model": "gpt-6-luna"` con 0.1, 0.5 y 0.01. El Job se niega a correr un modelo sin tarifas.
  `us-central1-docker.pkg.dev/gravelworks-dev/gravelworks-takeoff/api@sha256:...` (no usar el ejemplo).
- Para GPT Astra: `takeoff_assistant_backend: "openai"`, `enable_openai: true`
  (secreto con versión habilitada), `takeoff_openai_model: "gpt-6.3-astra"`.
  Si se conocen y verificaron para esa cuenta/modelo, completar las tres tarifas numéricas
  `takeoff_openai_price_input`, `takeoff_openai_price_output`,
  `takeoff_openai_price_cached_input` en USD/millón de tokens. No inventar ni copiar precios de otro modelo:
  sin las tres tarifas, el lote OpenAI debe rechazar antes de consumir API.

El plan debe añadir solo el Job `gravelworks-cubicacion`, dos IAM bindings **sobre ese Job**
y el cambio de configuración de la API. El Job usa la misma imagen, cuenta, bucket, Cloud SQL,
secreto y configuración de modelo de la API; 1 tarea, 2 CPU, 4 GiB, timeout 1800 s y sin reintentos.
No se ejecuta al aplicar ni existe un scheduler.

- `gw-takeoff-run`: `roles/run.jobsExecutorWithOverrides` solo en ese Job para pasar el ID de revisión.
- `gw-takeoff-deploy`: `roles/run.developer` solo en ese Job para actualizar su imagen.
- El guard de Terraform impide grants públicos y eliminación del Job sin revisión manual.

Después de que el owner aplique y compruebe `terraform output takeoff_cubicacion_job`, habilitar
`TAKEOFF_CUBICACION_JOB_ENABLED=true` en el entorno GitHub **del repo takeoff**. En cada CD se actualizará
primero el Job y luego el servicio al mismo digest. Los dos updates no son una transacción: si falla el segundo, revisar la revisión activa y reconciliar la imagen del Job antes de lanzar una corrida. Si el switch de CD no coincide con la configuración real
de la API, el deploy se bloqueará para evitar versiones divergentes. Validar con una prueba local/fixture antes
de solicitar explícitamente una corrida real con presupuesto; nunca se ejecuta una corrida en CI.

## 2. Prod (`gravelworks-prod`)

Igual que dev, incluida la sección 1b solo si ya fue validada en dev, con estas diferencias:

- La configuración va en el **secreto** `PROD_GCP_TF_APP_CONFIG` (así lo lee hoy `terraform-prod.yml`) o en tu `prod.tfvars` local con `infra/production`.
- `takeoff_github_workflow_ref` termina en `@refs/heads/main`.
- Hazlo después de ver dev funcionando de punta a punta (sección 4).

## 3. Comprobaciones (cada proyecto)

```sh
P=gravelworks-dev; R=us-central1
# El proveedor solo confía en takeoff, rama y workflow correctos:
gcloud iam workload-identity-pools providers describe takeoff --project=$P --location=global \
  --workload-identity-pool=gravelworks-github --format='value(attributeCondition)'
# Quién puede usar la cuenta de despliegue (debe ser solo el principalSet del repo 1499579713):
gcloud iam service-accounts get-iam-policy gw-takeoff-deploy@$P.iam.gserviceaccount.com
# Quién invoca la API (debe ser solo gravelworks-run) y quién despliega (gw-takeoff-deploy):
gcloud run services get-iam-policy gravelworks-takeoff-api --project=$P --region=$R
# La cuenta de despliegue no tiene roles de proyecto:
gcloud projects get-iam-policy $P --flatten='bindings[].members' \
  --filter='bindings.members:gw-takeoff-deploy@' --format='value(bindings.role)'   # vacío
```

## 4. Prueba de punta a punta

1. Matías hace un push a `dev` de takeoff (o `gh workflow run deploy-gcp.yml --ref dev -R maramir6/gravelworks-takeoff`).
2. El run debe autenticar, publicar `…/gravelworks-takeoff/api@sha256:…` y dejar lista una revisión nueva.
3. Entrar con una cuenta del allowlist de IAP a la URL de `gravelworks`: `GET /api/health` debe venir de la API real (`engine_ready: true`).
4. Una cuenta fuera del allowlist no entra; la URL directa de `gravelworks-takeoff-api` responde 403 sin token.

## 5. Volver atrás

- **Una versión mala de la API:** `gcloud run services update-traffic gravelworks-takeoff-api --project=$P --region=$R --to-revisions=REVISION_ANTERIOR=100`. El próximo deploy vuelve a mover el tráfico a la revisión nueva.
- **Cortar el CD de takeoff:** en el repo de takeoff, `TAKEOFF_DEPLOY_ENABLED=false` en el entorno; o aquí, quitar el `roles/iam.workloadIdentityUser` de `gw-takeoff-deploy` (`gcloud iam service-accounts remove-iam-policy-binding …`) o deshabilitar el proveedor `takeoff` (`gcloud iam workload-identity-pools providers update-oidc takeoff … --disabled`).
- **Volver al placeholder:** `GW_BACKEND_URL` se quita solo si `enable_takeoff` vuelve a `false`; pero eso borra recursos protegidos y el chequeo de plan lo rechaza a propósito. Para eso, hablémoslo antes.

## Riesgos que quedan

- El repo de takeoff es privado y solo Matías es admin. Su protección es la de esa cuenta (MFA) más el entorno `gravelworks-prod`, que solo acepta despliegues desde `main`.
- La API comparte base de datos y bucket con la app. Es lo esperado: es el backend real. El placeholder no los usa.
- `gw-takeoff-deploy` con `run.developer` puede cambiar variables de entorno del servicio de la API (no su cuenta de ejecución, que exige `actAs` que solo tiene sobre `gw-takeoff-run`). El workflow solo cambia la imagen; Terraform reconcilia el resto en cada apply.
