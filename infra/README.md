# Infraestructura Google Cloud — dev

Este directorio prepara Terraform para Cloud Run con IAP, Cloud SQL PostgreSQL, almacenamiento privado, Artifact Registry y federación OIDC para GitHub Actions. No aplica recursos automáticamente. La región `us-central1` es provisional. La infraestructura y el despliegue inicial requieren una revisión explícita del plan y costos; Cloud SQL tiene costo continuo.

## Límites y seguridad

- El repositorio es público. Nunca subir secretos, claves, estado, planes, contraseñas de SQL, archivos `.tfvars` locales ni URLs firmadas. El bucket de estado y cualquier plan contienen datos potencialmente sensibles.
- Terraform crea solo la **metadata** de los secretos. Las versiones se cargan fuera de Terraform, para no introducir su contenido en el estado. Los administradores del proyecto, operadores autorizados del estado y quienes puedan desplegar código tienen acceso sensible indirecto.
- El backend de este repositorio es un placeholder de solo lectura: sirve el frontend y responde salud y una lista vacía de proyectos, pero no usa PostgreSQL, Cloud Storage ni el motor de cantidades. No está listo para datos reales. El backend real debe implementarse aquí sin copiar código de la referencia privada.
- El backend real deberá implementar las URL firmadas con IAM. Terraform concede Token Creator a la cuenta de ejecución sobre sí misma para el diseño previsto; ese permiso es potente. El placeholder aún no firma ni procesa archivos.
- El despliegue puede ejecutar código con la identidad de la app y sus secretos. Aunque no tenga permiso directo para administrar IAM, el deployer es sensible. Los cuatro integrantes del equipo tienen escritura, pero ninguno es administrador del repositorio ni puede configurar reglas de protección de rama. Para este proyecto corto, el equipo y los organizadores consideran suficiente que el acceso de escritura esté limitado a esas cuatro personas; esto reduce la exposición frente a terceros, pero no protege frente a la toma de control de una cuenta de GitHub autorizada.
- La instancia usa IP pública de Cloud SQL sin redes autorizadas y la conexión se hace mediante el volumen de Cloud SQL de Cloud Run, no con contraseñas o IP expuestas al navegador. Restringir las conexiones y revisar el número máximo de conexiones del backend antes de escalar.

## Requisitos previos

1. Activar facturación en el proyecto de Google Cloud elegido y confirmar región, costos y permisos. Usar un proyecto de desarrollo y revisar la disponibilidad/cuota de los servicios elegidos.
2. La federación solo acepta este repositorio y organización por ID numérico, el workflow de despliegue en `dev` y los eventos configurados. Cada push a `dev` ejecuta CI antes de autenticar o desplegar; el build/deploy automático requiere que CI pase y que su variable esté habilitada. El equipo no puede configurar protección de ramas porque no tiene permisos de administrador del repositorio. El control compensatorio acordado con los organizadores es limitar escritura a los cuatro integrantes del equipo y mantener la autenticación multifactor y la seguridad de sus cuentas. Si una cuenta autorizada se compromete, el atacante podría modificar y enviar código/workflows a una rama de confianza y obtener las capacidades OIDC permitidas para ese flujo; la condición OIDC valida el contexto GitHub, no que el cambio haya sido revisado por otra persona. Mantener mínimos los permisos de cada identidad federada.
3. El pool, proveedor OIDC y cuenta `gravelworks-deploy` ya se crearon con gcloud porque aún no existe un bucket de estado. Importarlos al estado de Terraform antes de aplicar; no crear una segunda identidad.
4. Preparar acceso local para Terraform por Application Default Credentials con la identidad administrativa adecuada. El proyecto actual no pertenece a una organización: la primera configuración de IAP y el acceso de usuarios externos pueden requerir configuración OAuth manual en Cloud Console. No desactivar IAP para evitar este paso.
5. Crear un bucket dedicado para estado, privado, con acceso uniforme y prevención de acceso público, versionado y acceso IAM restringido. Se crea una vez con una identidad de bootstrap, fuera de este estado para evitar la dependencia circular. La identidad que ejecute Terraform necesita acceso al bucket; el deployer de GitHub **no** debe recibirlo. No usar el bucket de archivos de la app.

## Aplicación por etapas

1. Copiar `terraform/dev.tfvars.example` a un archivo local `terraform/dev.tfvars` e introducir valores confirmados. Este archivo está ignorado por Git. `enable_service` y `enable_federation` comienzan en `false`.
2. Inicializar el backend remoto sin escribir secretos en los argumentos:

   ```sh
   terraform -chdir=infra/terraform init -backend-config="bucket=BUCKET_PRIVADO_DE_ESTADO"
   terraform -chdir=infra/terraform plan -var-file=dev.tfvars
   ```

   Revisar recursos, permisos y costos; después aplicar el plan aprobado. La salida y el plan deben permanecer privados. La aplicación inicial crea Cloud SQL y por tanto inicia costos; no crearla sin confirmar que el proyecto tiene facturación habilitada y que los costos están aprobados.
3. Crear el usuario de base de datos y su contraseña fuera de Terraform. Crear una versión del secreto `gravelworks-database-url` de forma segura, usando Secret Manager y un método que no exponga el valor en comandos, logs o historial. La URL de SQLAlchemy debe utilizar el socket `/cloudsql/PROJECT:REGION:INSTANCE` (y escapar correctamente las credenciales). El backend ejecuta migraciones al iniciar, de modo que la cuenta de base de datos necesita los permisos de esquema adecuados. Para el asistente Claude, crear de igual forma una versión de `gravelworks-anthropic-api-key` y activar `enable_assistant`.

   Para cubicaciones con OpenAI, Terraform crea el secreto `gravelworks-openai-api-key` y concede `secretAccessor` solo a la cuenta runtime de Cloud Run. Primero aplicar Terraform con el servicio aún deshabilitado para crear el secreto; luego cargar la key de forma interactiva, sin ponerla en argumentos ni archivos del repo:

   ```sh
   read -r -s -p 'OpenAI API key: ' OPENAI_API_KEY; echo
   printf '%s' "$OPENAI_API_KEY" | gcloud secrets versions add gravelworks-openai-api-key --data-file=- --project=PROJECT_ID
   unset OPENAI_API_KEY
   ```

   Una vez que exista una versión, poner `enable_openai = true` en el `dev.tfvars`/`prod.tfvars` local y aplicar Terraform para exponerla al contenedor como `OPENAI_API_KEY` (referencia a `latest`, no el valor en Terraform). No habilitarlo antes de cargar una versión, pues Cloud Run necesita resolver el secreto al iniciar. La opción no implementa por sí sola la llamada a OpenAI: el backend debe leer esa variable y ejecutar la integración de cubicación. Sigue la [guía detallada para habilitar la API key de OpenAI](../docs/openai-api-key.md), especialmente si Terraform se aplica desde GitHub Actions.

   Solo para la demo, `takeoff_presupuesto_sin_aprobacion = true` (en `GCP_TF_APP_CONFIG` si se aplica desde Actions) entrega `GW_PRESUPUESTO_SIN_APROBACION=1` al servicio de takeoff y al Job de cubicación: el presupuesto valoriza la cantidad propuesta sin aprobación profesional, y la oferta sigue sin poder cerrarse mientras haya inclusiones pendientes. Por defecto es `false` y el plan no cambia. Como las opciones manuales del workflow son solo para la instalación inicial, un cambio de esta configuración se aplica con un push a `dev` que toque `infra/**`, con `GCP_TF_AUTO_APPLY=true` y sin otro commit a `dev` mientras corre.
4. Construir y publicar la imagen de este monorepo. El placeholder escucha en `PORT` y sirve el frontend, pero aún no implementa PostgreSQL/GCS ni el motor; no usarlo con datos reales. Identificar la imagen por digest SHA-256.
5. Completar la configuración de OAuth para IAP del proyecto sin organización. Agregar miembros explícitos `user:` o `group:` al archivo local; poner `enable_service = true` y `image` con el digest. Ejecutar `plan`, revisar y aplicar. IAP debe quedar activo; no conceder `allUsers` ni `allAuthenticatedUsers`.
6. Añadir la URL HTTPS exacta de Cloud Run a `browser_origins`, revisar y aplicar nuevamente para habilitar CORS de subida PUT. Comprobar que las solicitudes de otros orígenes fallan. Para un dominio adicional se requiere agregar su origen exacto.
7. Poner `enable_federation = true`, importar la vinculación de Workload Identity User existente, revisar y aplicar. Verificar en el repositorio de GitHub las variables `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_DEPLOYER_SERVICE_ACCOUNT` con las salidas de Terraform. Son identificadores, no claves de cuenta de servicio. El workflow despliega el digest de la imagen construida para el commit que pasó CI.

## Estrategia de entrega y modelo de confianza

- **Cambios de aplicación:** el workflow de `dev` corre CI en pushes y pull requests. En un push a `dev`, solo después de que pasen los checks, la identidad de despliegue puede construir y publicar la imagen inmutable asociada al commit actual. El despliegue automático depende de `GCP_AUTO_DEPLOY`; si está apagado, el workflow publica la imagen pero no modifica Cloud Run. El workflow rechaza desplegar si `dev` avanzó mientras el build estaba en cola.
- **Cambios de infraestructura:** un workflow distinto de Terraform, con pool OIDC y cuenta de servicio separados, ejecuta plan/aplicación tras CI cuando `GCP_TF_AUTO_APPLY` está habilitado. Pull requests no aplican recursos. Los planes se revisan mediante validaciones de seguridad y los estados se mantienen en el bucket privado; los cambios de IAM dependen de esta identidad administrativa y deben revisarse con especial cuidado.
- **Separación de privilegios:** el deployer de aplicación puede publicar/actualizar la imagen, no administrar IAM ni acceder al estado. La identidad de Terraform tiene privilegios más amplios para gestionar infraestructura. La cuenta runtime de Cloud Run accede únicamente a los servicios/secrets que necesita la aplicación. Las claves de servicio de larga duración no se usan para GitHub: la federación OIDC entrega credenciales temporales bajo restricciones de repositorio, rama, workflow y evento.
- **Acceso GitHub y riesgo aceptado:** hay cuatro personas con escritura y ninguna con administración del repositorio. El equipo pidió a los organizadores protección de rama y le indicaron que, dado que solo esas cuatro cuentas tienen escritura, el acceso es suficientemente restringido para un proyecto breve. No contamos con protección de rama ni aprobación obligatoria de PR que GitHub haga cumplir. Es una decisión proporcional al plazo, no una garantía: el riesgo relevante es que se comprometa una de esas cuatro cuentas o una sesión/token; en ese caso se podrían introducir cambios a la rama confiable y usar las identidades OIDC autorizadas. Los checks CI reducen errores y algunos cambios peligrosos, pero no son aprobación humana independiente ni bloquean por sí solos el uso de una cuenta comprometida.
- **Medidas compensatorias prácticas:** mantener MFA resistente a phishing/passkeys donde esté disponible; proteger correo, recuperación y dispositivos; no compartir sesiones/tokens; revisar el actor y diff de cada push/PR antes de integrar; avisar inmediatamente al equipo si hay actividad inesperada; mantener el despliegue automático apagado mientras no se necesite y confirmar el digest/revisión antes de habilitarlo; alertar/revisar cambios de IAM, despliegues y secretos. La revisión entre compañeros es un procedimiento del equipo, no un control técnico de branch protection.

## Brechas y trabajo pendiente

1. **Backend funcional y controles de abuso:** el backend del repositorio sigue siendo placeholder; no se ha verificado autorización por objeto/proyecto, validación y límites de PDF, cuotas/rate limiting, límites de gasto de IA, protección contra abuso de URLs firmadas, ni borrado/retención de archivos. No usar con información sensible o datos reales hasta implementar y probar estos controles.
2. **Identidad Terraform de alto impacto:** el flujo de Terraform necesita roles administrativos y puede modificar IAM y recursos. Confirmar exactamente qué permisos requiere, reducir roles cuando sea posible y auditar qué workflows/ramas/eventos pueden impersonarla. Una cuenta GitHub comprometida con escritura puede ser especialmente crítica aquí.
3. **Revisión independiente no exigible por GitHub:** documentar/revisar cambios de workflow, Terraform, Dockerfile e IAM antes de integrar; considerar pedir a los organizadores elevación temporal de un responsable o reglas de protección, si es factible. Si no, explicitar que la revisión manual es una mitigación operativa.
4. **GCP no auditado de forma continua:** revisar regularmente IAM heredado del proyecto, bindings de bucket/Secret Manager, IAP allowlist, Cloud Run ingress/invoker, imágenes por digest y auditoría de Cloud Logging. Definir alertas y quién responde. No depender solo de Terraform: hay recursos bootstrap/OAuth que pueden quedar fuera del estado de app.
5. **Base de datos y disponibilidad/costos:** la instancia está configurada con IP pública (sin redes autorizadas), aunque Cloud Run usa el conector/socket de Cloud SQL. Considerar IP privada si la red lo permite; establecer presupuesto/alertas, backups y política de restauración probada. `max_instance_count` bajo limita costo/capacidad pero no reemplaza cuotas y controles de abuso.
6. **Cadena de suministro:** revisar dependencias, imágenes base por digest, acciones fijadas a SHA, permisos mínimos de workflows, escaneo de imagen y procedencia/SBOM. La imagen privada/backend y el proceso completo de build son componentes de confianza; validar que el digest desplegado corresponde al commit y checks esperados.
7. **Verificación operativa:** ejecutar pruebas autenticadas/denegadas de IAP, permisos de usuario, API y subida firmada en un entorno de prueba; probar rollback a digest anterior y restauración de DB/archivos. `terraform validate`, CI y el redirect anónimo no prueban los controles internos de la aplicación.

La imagen de Cloud Run es la propiedad que Terraform ignora después del despliegue inicial, para que el workflow de aplicación pueda actualizarla. Reconciliar siempre el digest real del servicio con el build/commit aprobado.

## Validación

- `terraform -chdir=infra/terraform fmt -check -recursive` y `terraform -chdir=infra/terraform validate` después de `init -backend=false`.
- Revisar el plan con el estado real y comprobar ausencia de cambios ajenos antes de cada aplicación.
- Verificar que cuentas no autorizadas y anónimos no accedan a la app, y que una identidad autorizada sí pueda. Verificar el rechazo de tokens OIDC de forks, ramas y workflows no autorizados; comprobar que el workflow autorizado puede intercambiar un token sin imprimirlo en el registro.
- Probar salud, creación de proyectos, conexión PostgreSQL, subida directa y procesamiento PDF, páginas, cantidades y persistencia tras una nueva revisión de Cloud Run. No asumir que `terraform validate` prueba estos flujos.

## Ensamblaje de la imagen

El `Dockerfile` compila el frontend y lo sirve con el placeholder FastAPI y Poppler en un único contenedor. Las imágenes base están fijadas por digest. No necesita código ni imágenes del repositorio de referencia.

```sh
docker build -t gravelworks:local .
docker run --rm -p 8080:8080 gravelworks:local
```

La ruta `/api/health` identifica explícitamente el placeholder. Las operaciones aún no implementadas devuelven `501`; no se guardan datos de proyecto.

### API real en un servicio aparte

La API real puede vivir en otro servicio de Cloud Run, incluso en otro proyecto. Para conectarla, se define `takeoff_backend_url` con la URL de ese servicio, ya sea en `GCP_TF_APP_CONFIG` o como valor por defecto en `infra/terraform/variables.tf`. Al aplicarse Terraform, el servicio recibe `GW_BACKEND_URL` y reenvía `/api` y `/cad` con un ID token de `gravelworks-run` (ver `backend/README.md`).

Ese servicio debe dar `roles/run.invoker` a `gravelworks-run@<proyecto>.iam.gserviceaccount.com` y a nadie más. El navegador solo ve este origen, así que no hace falta CORS ni una segunda autenticación. La excepción son las URL firmadas de Cloud Storage del otro proyecto: ese bucket necesita CORS para el origen de este servicio.

## Adoptar los recursos de OIDC existentes

El pool `gravelworks-github`, proveedor `github`, cuenta `gravelworks-deploy` y su vinculación `roles/iam.workloadIdentityUser` se crearon con gcloud para preparar la conexión antes de habilitar facturación. La cuenta no tiene roles de proyecto ni permisos de despliegue por ahora. Las APIs IAM, IAM Credentials, STS y Cloud Resource Manager se activaron en el proyecto. Para evitar intentar recrearlos, después de configurar el backend remoto de Terraform y `dev.tfvars` con `enable_federation = true`, reemplazar `PROJECT_ID`, `PROJECT_NUMBER` y `REPOSITORY_ID` con los valores del proyecto y repositorio, e importar sus identificadores al estado antes de aplicar:

```sh
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_service_account.deployer 'projects/PROJECT_ID/serviceAccounts/gravelworks-deploy@PROJECT_ID.iam.gserviceaccount.com'
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_iam_workload_identity_pool.github 'projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github'
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_iam_workload_identity_pool_provider.github 'projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github/providers/github'
terraform -chdir=infra/terraform import -var-file=dev.tfvars 'module.app.google_service_account_iam_member.github_deployer[0]' 'projects/PROJECT_ID/serviceAccounts/gravelworks-deploy@PROJECT_ID.iam.gserviceaccount.com roles/iam.workloadIdentityUser principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github/attribute.repository_id/REPOSITORY_ID'
```

Revisar el plan posterior a los imports antes de aplicar; no hay claves de servicio ni valores secretos en estos identificadores. El workflow debe llegar a `dev` por el flujo de PR del equipo. La conexión se validó previamente en la rama de feature y esa excepción ya fue retirada.

El despliegue de imágenes se inicia con un push a la rama autorizada. No existe un despliegue manual de un digest arbitrario, ya que no demostraría que la imagen corresponde al commit que pasó CI.

## Producción

`infra/production` utiliza el mismo módulo que desarrollo, pero con estado independiente (`gravelworks/prod`), un proyecto y bucket de estado dedicados y una cuenta de despliegue distinta por proyecto. Su proveedor OIDC acepta solo `main` y `.github/workflows/deploy-prod.yml`; no acepta tokens de `dev`. Las variables de GitHub de producción usan el prefijo `PROD_GCP_`.

Copiar `production/prod.tfvars.example` a un archivo local ignorado, configurar el proyecto y sus miembros IAP confirmados, e inicializar el backend de producción con su propio bucket privado. El pool, proveedor y cuenta de despliegue de producción se prepararon antes de habilitar facturación: importarlos a `module.app` usando los comandos de la sección anterior, con `-chdir=infra/production` y los identificadores del proyecto de producción. Activar `enable_federation` para importar la vinculación existente. Nunca reutilizar el archivo de estado de desarrollo. Revisar el plan y los costos antes de aplicar.

El primer despliegue requiere facturación, una imagen publicada del monorepo, una versión del secreto de base de datos y la configuración de OAuth/IAP. El workflow de producción se ejecuta únicamente en `main` y espera a que pasen las pruebas antes de autenticar y desplegar. La identidad no recibe permisos de despliegue hasta que Terraform configure el servicio.

## Terraform y CI/CD

La infraestructura de la app tiene configuración Terraform. `infra/bootstrap` administra el bucket de estado, la cuenta de CI de Terraform, su pool OIDC separado y los roles; `infra/terraform` y `infra/production` administran la app. Los recursos creados antes de Terraform se deben importar, nunca recrear.

En cada proyecto se debe hacer un bootstrap inicial con un administrador: copiar `infra/bootstrap/*.tf` y su lockfile a un directorio privado, cambiar **solo en esa copia** el backend GCS por local, inicializar y aplicar con `enable_ci_bindings = false`, y migrar ese estado al bucket creado usando `terraform init -migrate-state` con el prefijo `gravelworks/bootstrap/dev` o `gravelworks/bootstrap/main`. Conservar una copia privada del estado local hasta verificar la migración. En los proyectos existentes, el bucket y la identidad de bootstrap ya se crearon y sus estados se migraron.

Los recursos OIDC de aplicación ya se importaron en sus estados respectivos. Revisar los planes reales antes de aplicar; una marca `sensitive` puede aparecer como cambio sin cambiar el valor.

Para habilitar Terraform en CI después de integrar y revisar los workflows:

1. Con una identidad administradora humana, revisar y aplicar el bootstrap de cada proyecto con `enable_ci_bindings = true`.
2. Configurar las variables de repositorio `GCP_TF_STATE_BUCKET`, `GCP_TF_SERVICE_ACCOUNT`, `GCP_TF_WORKLOAD_IDENTITY_PROVIDER` y sus equivalentes `PROD_GCP_*`. Son identificadores, no claves. Guardar `GCP_TF_BOOTSTRAP_CONFIG` como secreto de GitHub; para desarrollo, `GCP_TF_APP_CONFIG` es una **variable** de Actions (no contiene credenciales) y se lee desde `vars.GCP_TF_APP_CONFIG`. Producción está fuera del alcance de esta migración: su workflow sigue leyendo `PROD_GCP_TF_APP_CONFIG` como secreto hasta que se configure el entorno productivo.
3. El JSON secreto de bootstrap debe incluir proyecto, región, bucket, IDs numéricos de repo y propietario, repo `OWNER/NAME`, rama y `enable_ci_bindings: true`. El JSON variable de app debe incluir proyecto, región, IDs, `github_workflow_ref`, `enable_federation: true`, `enable_service`, `enable_assistant`, `enable_database`, `enable_gcs_uploads` y `browser_origins`; `enable_openai` es opcional y el validador lo completa como `false` si se omite. Si se habilita el servicio, también requiere `image` e `iap_members`. No incluir valores de claves API en esta configuración. El validador rechaza configuraciones cruzadas o campos requeridos inválidos.

   En desarrollo, `GCP_TF_APP_CONFIG` debe reflejar la configuración aprobada del servicio actual. Mantener `enable_openai` en `false` mientras OpenAI no esté habilitado; si se omite, el validador también aplica ese valor seguro por defecto. Evitar copiar valores de configuración sujetos a cambio o listas de miembros a documentación pública.
4. Tras importar los recursos existentes y revisar costos, poner `GCP_TF_AUTO_APPLY` o `PROD_GCP_TF_AUTO_APPLY` en `true`. No hay applies en pull requests. Tanto los pushes como la ejecución manual esperan a que pasen las pruebas de frontend, backend, infraestructura y contenedor antes del apply. Los planes, estados y logs completos permanecen en el runner o bucket privado; CI rechaza planes con IAP desactivado, acceso público conocido, claves de servicio o eliminación de recursos protegidos.
5. Con Artifact Registry creado y el permiso de escritura del deployer aplicado por Terraform, `GCP_IMAGE_BUILD_ENABLED = true` (o `PROD_GCP_IMAGE_BUILD_ENABLED`) compila y publica la imagen en cada push de la rama correspondiente. Al principio, mantener `GCP_AUTO_DEPLOY`/`PROD_GCP_AUTO_DEPLOY` en `false`: usar el digest publicado para crear el servicio con Terraform, IAP y secretos. Solo después activar el despliegue automático. Los workflows actualizan la imagen existente sin alterar IAP; la cuenta de despliegue no tiene permisos de administrar IAM.

Los trabajos de Terraform e imagen usan la misma cola por entorno para no modificar Cloud Run simultáneamente. El orden entre workflows no está garantizado: si una actualización de infraestructura y una de aplicación llegan juntas, revisar ambos resultados y repetir el despliegue si fuera necesario. Los jobs rechazan un commit si la rama ya avanzó.

### OAuth de IAP en desarrollo

El proyecto `gravelworks-dev` no pertenece a una organización, por lo que IAP usa un cliente OAuth personalizado creado en Google Auth Platform. El consentimiento está en modo de pruebas; además del rol IAP, cada persona necesita estar en la lista de usuarios de prueba. El proveedor OAuth y su consentimiento requieren configuración en Google Cloud Console.

`infra/terraform/iap-oauth.tf` administra la configuración IAP de Cloud Run y protege el recurso contra eliminación. El secreto del cliente se configura por separado en IAP y no se escribe en el estado de Terraform; la configuración ignora cambios en ese campo. Para rotarlo, actualizar el secreto en IAP de forma segura y conservarlo fuera del repositorio. Terraform no puede restaurar automáticamente el secreto si se pierde.

En cada entorno, los workflows de imagen y de Terraform ejecutan los mismos controles de CI antes de modificar recursos. Si cualquiera falla, se cancela el trabajo dependiente. Cuando un mismo push modifica infraestructura, ambos workflows ejecutan esos controles por separado para conservar sus identidades OIDC independientes; eso añade tiempo de CI, pero evita ejecuciones de CD sin pruebas. Los checks de PR no reemplazan los del commit de la rama de destino.

### Initial DEV database and private takeoff bootstrap (staged CI)

The first database must be provisioned before Cloud Run can mount the
`gravelworks-database-url:latest` secret. Do not run a normal full apply with
`enable_database=true` when the secret has no version. This sequence is DEV only
(`gravelworks-dev`); it uses the existing Terraform CI identity and state. Cloud
SQL has a recurring cost even when idle. Keep model providers and the cubicacion
Job disabled during bootstrap.

1. Wait for in-flight DEV Terraform and deployment workflows to finish. Disable
   `GCP_TF_AUTO_APPLY` (repository Actions variable), keeping it disabled until
   the complete app configuration has been applied successfully.
2. From the public repository, run
   `gh workflow run terraform.yml --ref dev -f mode=plan-database`.
   Review the plan's safe resource/action summary and keep its review fingerprint.
   The plan must create **only** the PostgreSQL instance, its application
   database and/or database secret metadata. No gateway or IAM changes occur.
3. After approval, dispatch
   `gh workflow run terraform.yml --ref dev -f mode=apply-database -f reviewed_plan=<fingerprint>`.
   This reruns the gated plan and checks that the fingerprint is identical before
   applying its saved local plan. If it differs, review a fresh plan-only run.
   Plans and secret values are never uploaded as artifacts.
4. Have an authorized operator securely set the application database credentials,
   create the enabled database-url secret version outside Terraform and verify the
   application's schema privileges. No password, connection string or secret
   version content belongs in GitHub Actions variables, Terraform or logs.
5. Update the existing **DEV** `GCP_TF_APP_CONFIG` repository variable, preserving
   unrelated configuration: enable database, uploads and takeoff, set the exact
   takeoff repository/owner/workflow identifiers, and include the gateway HTTPS
   origin in CORS. Leave assistant, OpenAI and cubicacion Job flags disabled.
6. Run `gh workflow run terraform.yml --ref dev -f mode=plan-app`. The workflow
   verifies the database instance and application database state, enabled latest
   secret version and actual gateway CORS origin before planning. Inspect the
   plan summary, then use
   `gh workflow run terraform.yml --ref dev -f mode=apply-app -f reviewed_plan=<fingerprint>`.
   It will refuse all deletes, replacements and mismatched plans. The full
   apply enables the private API service. Deploy the private repository's real
   immutable API image promptly: the first infrastructure revision is only a
   bootstrap image, not a functioning API.
7. Verify IAP and private API IAM, PostgreSQL, authenticated gateway/API health,
   and the signed-upload flow. Restore automatic apply only when the persistent
   DEV app configuration matches Terraform state. Do not enable paid model
   features or execute a cubicacion Job as part of bootstrap.

These manual modes require `GCP_TF_AUTO_APPLY=false` and the exact DEV workflow
ref. Push-triggered automatic apply behavior is unchanged. An interrupted apply
must be followed by a fresh reviewed plan. This procedure does not change PROD.

> Dev (2026-12-19): asistente de la API de takeoff con OpenAI (`enable_openai`, `takeoff_assistant_backend = openai`) para la demo; clave en `gravelworks-openai-api-key`.
> Dev (2026-12-19): cubicación por lote con el Job `gravelworks-cubicacion` (OpenAI, tarifas verificadas por token) para la demo.
> Dev (2026-12-20): se reintenta el apply del Job `gravelworks-cubicacion` (el anterior se omitió porque el CI del frontend estaba rojo).
> Dev (2026-12-20): configuración del Job `gravelworks-cubicacion` cargada en `GCP_TF_APP_CONFIG` (tarifas OpenAI 8 / 0,4 / 40 USD por millón).
> Dev (2026-12-20): el Job arranca con el digest de la imagen desplegada de la API de takeoff.
> Dev (2026-12-20): reintento 1 del apply del Job de cubicación.
> Dev (2026-12-20): modelo de takeoff `gpt-6.2-sol` (2 / 0,10 / 10 USD por millón) para abaratar el demo.
