# Infraestructura Google Cloud — dev

Este directorio prepara Terraform para Cloud Run con IAP, Cloud SQL PostgreSQL, almacenamiento privado, Artifact Registry y federación OIDC para GitHub Actions. No aplica recursos automáticamente. La región `us-central1` es provisional. La infraestructura y el despliegue inicial requieren una revisión explícita del plan y costos; Cloud SQL tiene costo continuo.

## Límites y seguridad

- El repositorio es público. Nunca subir secretos, claves, estado, planes, contraseñas de SQL, archivos `.tfvars` locales ni URLs firmadas. El bucket de estado y cualquier plan contienen datos potencialmente sensibles.
- Terraform crea solo la **metadata** de los secretos. Las versiones se cargan fuera de Terraform, para no introducir su contenido en el estado. Los administradores del proyecto, operadores autorizados del estado y quienes puedan desplegar código tienen acceso sensible indirecto.
- El backend de este repositorio es un placeholder de solo lectura: sirve el frontend y responde salud y una lista vacía de proyectos, pero no usa PostgreSQL, Cloud Storage ni el motor de cantidades. No está listo para datos reales. El backend real debe implementarse aquí sin copiar código de la referencia privada.
- El backend real deberá implementar las URL firmadas con IAM. Terraform concede Token Creator a la cuenta de ejecución sobre sí misma para el diseño previsto; ese permiso es potente. El placeholder aún no firma ni procesa archivos.
- El despliegue puede ejecutar código con la identidad de la app y sus secretos. Aunque no tenga permiso directo para administrar IAM, el deployer es sensible. Un escritor con acceso a `dev` puede modificar el workflow y utilizar la identidad federada; proteger la rama y exigir revisión antes de permitir despliegues automáticos.
- La instancia usa IP pública de Cloud SQL sin redes autorizadas y la conexión se hace mediante el volumen de Cloud SQL de Cloud Run, no con contraseñas o IP expuestas al navegador. Restringir las conexiones y revisar el número máximo de conexiones del backend antes de escalar.

## Requisitos previos

1. Activar facturación en el proyecto de Google Cloud elegido y confirmar región, presupuesto y permisos. Usar un proyecto de desarrollo y revisar la disponibilidad/cuota de los servicios elegidos.
2. La federación solo acepta este repositorio y organización por ID numérico, el workflow de despliegue en `dev` y eventos de push o ejecución manual. Cada push a `dev` ejecuta CI antes de autenticar o desplegar; el despliegue automático solo ocurre si CI pasa y está habilitado. Sin protección de ramas ni aprobación de entorno, cualquier cuenta o GitHub App con escritura en `dev` puede modificar el workflow y usar la identidad federada. Mantener mínimos los permisos del deployer.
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

   Revisar recursos, permisos y costos; después aplicar el plan aprobado. La salida y el plan deben permanecer privados. La aplicación inicial crea Cloud SQL y por tanto inicia costos; no crearla sin confirmar facturación y presupuesto.
3. Crear el usuario de base de datos y su contraseña fuera de Terraform. Crear una versión del secreto `gravelworks-database-url` de forma segura, usando Secret Manager y un método que no exponga el valor en comandos, logs o historial. La URL de SQLAlchemy debe utilizar el socket `/cloudsql/PROJECT:REGION:INSTANCE` (y escapar correctamente las credenciales). El backend ejecuta migraciones al iniciar, de modo que la cuenta de base de datos necesita los permisos de esquema adecuados. Opcionalmente crear una versión de `gravelworks-anthropic-api-key` y activar `enable_assistant`.
4. Construir y publicar la imagen de este monorepo. El placeholder escucha en `PORT` y sirve el frontend, pero aún no implementa PostgreSQL/GCS ni el motor; no usarlo con datos reales. Identificar la imagen por digest SHA-256.
5. Completar la configuración de OAuth para IAP del proyecto sin organización. Agregar miembros explícitos `user:` o `group:` al archivo local; poner `enable_service = true` y `image` con el digest. Ejecutar `plan`, revisar y aplicar. IAP debe quedar activo; no conceder `allUsers` ni `allAuthenticatedUsers`.
6. Añadir la URL HTTPS exacta de Cloud Run a `browser_origins`, revisar y aplicar nuevamente para habilitar CORS de subida PUT. Comprobar que las solicitudes de otros orígenes fallan. Para un dominio adicional se requiere agregar su origen exacto.
7. Poner `enable_federation = true`, importar la vinculación de Workload Identity User existente, revisar y aplicar. Verificar en el repositorio de GitHub las variables `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_DEPLOYER_SERVICE_ACCOUNT` con las salidas de Terraform. Son identificadores, no claves de cuenta de servicio. El workflow despliega el digest de la imagen construida para el commit que pasó CI.

El despliegue de imagen usa una cuenta limitada y no administra IAM. Los workflows de Terraform usan otra cuenta y otro pool OIDC; la administración de IAM requiere permisos elevados. Las ramas autorizadas no están protegidas: cualquier escritor de `dev` o `main` puede modificar el respectivo workflow y usar su identidad. La imagen de Cloud Run es la única propiedad que Terraform ignora después del despliegue inicial.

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

## Producción

`infra/production` utiliza el mismo módulo que desarrollo, pero con estado independiente (`gravelworks/prod`), un proyecto y bucket de estado dedicados y una cuenta de despliegue distinta por proyecto. Su proveedor OIDC acepta solo `main` y `.github/workflows/deploy-prod.yml`; no acepta tokens de `dev`. Las variables de GitHub de producción usan el prefijo `PROD_GCP_`.

Copiar `production/prod.tfvars.example` a un archivo local ignorado, configurar el proyecto y sus miembros IAP confirmados, e inicializar el backend de producción con su propio bucket privado. El pool, proveedor y cuenta de despliegue de producción se prepararon antes de habilitar facturación: importarlos a `module.app` usando los comandos de la sección anterior, con `-chdir=infra/production` y los identificadores del proyecto de producción. Activar `enable_federation` para importar la vinculación existente. Nunca reutilizar el archivo de estado de desarrollo. Revisar el plan y los costos antes de aplicar.

El primer despliegue requiere facturación, una imagen publicada del monorepo, una versión del secreto de base de datos y la configuración de OAuth/IAP. El workflow de producción se ejecuta únicamente en `main` y espera a que pasen las pruebas antes de autenticar y desplegar. La identidad no recibe permisos de despliegue hasta que Terraform configure el servicio.

## Terraform y CI/CD

Todos los recursos cloud del despliegue y del monitor de presupuesto tienen configuración Terraform. `infra/bootstrap` administra el bucket de estado, la cuenta de CI de Terraform, su pool OIDC separado y los roles; `infra/terraform` y `infra/production` administran la app; `infra/billing` administra el presupuesto y Pub/Sub existentes. Los recursos creados antes de Terraform se deben importar, nunca recrear.

En cada proyecto se debe hacer un bootstrap inicial con un administrador: copiar `infra/bootstrap/*.tf` y su lockfile a un directorio privado, cambiar **solo en esa copia** el backend GCS por local, inicializar y aplicar con `enable_ci_bindings = false`, y migrar ese estado al bucket creado usando `terraform init -migrate-state` con el prefijo `gravelworks/bootstrap/dev` o `gravelworks/bootstrap/main`. Conservar una copia privada del estado local hasta verificar la migración. En los proyectos existentes, el bucket y la identidad de bootstrap ya se crearon y sus estados se migraron.

Los recursos OIDC de aplicación ya se importaron en sus estados respectivos. El presupuesto combinado, su topic, suscripción y binding de publicación también se importaron en el estado de `infra/billing` de desarrollo. Revisar los planes reales antes de aplicar; una marca `sensitive` puede aparecer como cambio sin cambiar el valor.

Para habilitar Terraform en CI después de integrar y revisar los workflows:

1. Con una identidad administradora humana, revisar y aplicar el bootstrap de cada proyecto con `enable_ci_bindings = true`. En desarrollo, `manage_billing_budget = true` y la cuenta de facturación permiten administrar el presupuesto; en producción debe ser `false`. Los permisos de IAM de la cuenta de facturación pueden requerir un administrador humano para sus cambios.
2. Configurar las variables de repositorio `GCP_TF_STATE_BUCKET`, `GCP_TF_SERVICE_ACCOUNT`, `GCP_TF_WORKLOAD_IDENTITY_PROVIDER` y sus equivalentes `PROD_GCP_*`. Son identificadores, no claves. Guardar como secretos de GitHub `GCP_TF_BOOTSTRAP_CONFIG`, `GCP_TF_APP_CONFIG`, y opcionalmente `GCP_TF_BILLING_CONFIG`; para producción usar el prefijo `PROD_GCP_`. Cada secreto es un objeto JSON de variables Terraform; no incluir contraseñas ni versiones de secretos en él.
3. El JSON de bootstrap debe incluir explícitamente proyecto, región, bucket, IDs numéricos de repo y propietario, repo `OWNER/NAME`, rama, `enable_ci_bindings: true` y `manage_billing_budget`. El JSON de app debe incluir proyecto, región, IDs, `github_workflow_ref`, `enable_federation: true`, `enable_service`, `enable_assistant` y `browser_origins`; si se habilita el servicio, también requiere `image` e `iap_members`. El validador de CI rechaza configuraciones cruzadas o incompletas.
4. Tras importar los recursos existentes y revisar costos, poner `GCP_TF_AUTO_APPLY` o `PROD_GCP_TF_AUTO_APPLY` en `true`. Para incluir el presupuesto solo en desarrollo, configurar `GCP_TF_BILLING_CONFIG` y poner `GCP_TF_BILLING_ENABLED` en `true`. No hay applies en pull requests. Tanto los pushes como la ejecución manual esperan a que pasen las pruebas de frontend, backend, infraestructura y contenedor antes del apply. Los planes, estados y logs completos permanecen en el runner o bucket privado; CI rechaza planes con IAP desactivado, acceso público conocido, claves de servicio o eliminación de recursos protegidos.
5. Con Artifact Registry creado y el permiso de escritura del deployer aplicado por Terraform, `GCP_IMAGE_BUILD_ENABLED = true` (o `PROD_GCP_IMAGE_BUILD_ENABLED`) compila y publica la imagen en cada push de la rama correspondiente. Al principio, mantener `GCP_AUTO_DEPLOY`/`PROD_GCP_AUTO_DEPLOY` en `false`: usar el digest publicado para crear el servicio con Terraform, IAP y secretos. Solo después activar el despliegue automático. Los workflows actualizan la imagen existente sin alterar IAP; la cuenta de despliegue no tiene permisos de administrar IAM.

Los trabajos de Terraform e imagen usan la misma cola por entorno para no modificar Cloud Run simultáneamente. El orden entre workflows no está garantizado: si una actualización de infraestructura y una de aplicación llegan juntas, revisar ambos resultados y repetir el despliegue si fuera necesario. Los jobs rechazan un commit si la rama ya avanzó.

### Importar el monitor de presupuesto existente

Con el backend GCS de `infra/billing` inicializado en el bucket privado de desarrollo y un archivo local de variables, importar la API de presupuestos, la API Pub/Sub, el topic `google_pubsub_topic.budget`, la suscripción `google_pubsub_subscription.budget_worker`, el binding `google_pubsub_topic_iam_member.billing_publisher` y `google_billing_budget.combined` usando sus IDs existentes. Los recursos existentes ya se importaron en el proyecto de desarrollo; no crear duplicados. El presupuesto está en CLP y el guard local usa umbrales fijos en CLP: cualquier cambio de monto requiere actualizar y probar el guard antes de aplicar.

El guard solicitado corre como automatización local de Codex, no como recurso GCP: depende de este computador y credenciales `gcloud`. Los avisos de facturación llegan con retraso; ni el guard ni el presupuesto garantizan un tope exacto. Desvincular facturación puede borrar recursos y requiere reactivación manual.

### OAuth de IAP en desarrollo

El proyecto `gravelworks-dev` no pertenece a una organización, por lo que IAP usa un cliente OAuth personalizado creado en Google Auth Platform. El consentimiento está en modo de pruebas; además del rol IAP, cada persona necesita estar en la lista de usuarios de prueba. El proveedor OAuth y su consentimiento requieren configuración en Google Cloud Console.

`infra/terraform/iap-oauth.tf` administra la configuración IAP de Cloud Run y protege el recurso contra eliminación. El secreto del cliente se configura por separado en IAP y no se escribe en el estado de Terraform; la configuración ignora cambios en ese campo. Para rotarlo, actualizar el secreto en IAP de forma segura y conservarlo fuera del repositorio. Terraform no puede restaurar automáticamente el secreto si se pierde.

En cada entorno, los workflows de imagen y de Terraform ejecutan los mismos controles de CI antes de modificar recursos. Si cualquiera falla, se cancela el trabajo dependiente. Cuando un mismo push modifica infraestructura, ambos workflows ejecutan esos controles por separado para conservar sus identidades OIDC independientes; eso añade tiempo de CI, pero evita ejecuciones de CD sin pruebas. Los checks de PR no reemplazan los del commit de la rama de destino.
