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

## Takeoff worker (dev y prod)

El mismo módulo provisiona por entorno la infraestructura de cubicación: cola `takeoff-generation`, buckets privados/versionados `*-takeoff-inputs` y `*-takeoff-results`, Artifact Registry `gravelworks-takeoff`, identidades runtime/deployer/task-signer/Eventarc y el proveedor OIDC de Takeoff. La identidad de Takeoff solo puede publicar en su repositorio, actualizar el servicio Cloud Run `gravelworks-takeoff` y actuar como su cuenta runtime. Cloud Tasks se crea con `roles/cloudtasks.enqueuer` para GravelWorks; la cuenta task-signer solo tiene `roles/run.invoker` en el worker. Los snapshots y resultados tienen límites de lectura/escritura separados.

Takeoff usa `.github/workflows/deploy.yml` en `dev` y `.github/workflows/deploy-prod.yml` en `main`. Cada workflow espera a QA, autentica con OIDC contra el proyecto correspondiente, publica la imagen asociada al SHA, obtiene su digest y actualiza el servicio existente. No crea Cloud Run ni modifica IAM. El trust de prod valida además el environment GitHub `gravelworks-prod`; configurar ese environment con aprobación requerida antes de habilitar el deploy. El environment `gravelworks-dev` también debe declararse en GitHub, sin aprobación obligatoria.

El repo de Takeoff no usa los workflows Terraform de este repo. Para habilitar su CD, usar las salidas `takeoff_workload_identity_provider` y `takeoff_deployer_service_account` de cada proyecto y configurar **variables** de GitHub Actions en `maramir6/gravelworks-takeoff`:

| Dev (`gravelworks-dev` environment) | Prod (`gravelworks-prod` environment) |
| --- | --- |
| `GCP_PROJECT_ID=gravelworks-dev` | `GCP_PROJECT_ID=gravelworks-prod` |
| `GCP_REGION` (misma región Terraform) | `GCP_REGION` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `GCP_WORKLOAD_IDENTITY_PROVIDER` |
| `GCP_DEPLOYER_SERVICE_ACCOUNT` | `GCP_DEPLOYER_SERVICE_ACCOUNT` |
| `GCP_ARTIFACT_REPOSITORY=us-central1-docker.pkg.dev/gravelworks-dev/gravelworks-takeoff` | `GCP_ARTIFACT_REPOSITORY=us-central1-docker.pkg.dev/gravelworks-prod/gravelworks-takeoff` |
| `GCP_TAKEOFF_SERVICE=gravelworks-takeoff` | `GCP_TAKEOFF_SERVICE=gravelworks-takeoff` |
| `TAKEOFF_DEPLOY_ENABLED=false` until manually enabled | `TAKEOFF_DEPLOY_ENABLED=false` until manually enabled |

Primero aplicar Terraform con `enable_takeoff_federation = true`, worker y Eventarc deshabilitados. Después, usar el workflow dev para publicar la imagen; configurar `takeoff_image` al digest publicado y aplicar con `enable_takeoff_worker = true`. El deployer solo actualiza un servicio existente, por lo que no se debe habilitar CD antes de crear el worker. Repetir el proceso de promoción con el digest revisado en prod. Mantener `enable_takeoff_eventarc = false` hasta que GravelWorks implemente y pruebe el endpoint autenticado de importación; después configurar explícitamente receiver service/path, habilitar el trigger y verificar Eventarc mediante entrega autenticada real.

Los flags Takeoff se mantienen explícitos y desactivados en las configuraciones de CI por defecto. El worker no usa IAP; Cloud Run IAM exige identidad autenticada y solo Cloud Tasks recibe `roles/run.invoker`. El servicio de GravelWorks orientado al usuario mantiene IAP.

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
