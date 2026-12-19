# Infraestructura Google Cloud — dev

Este directorio prepara Terraform para Cloud Run con IAP, Cloud SQL PostgreSQL, almacenamiento privado, Artifact Registry y federación OIDC para GitHub Actions. No aplica recursos automáticamente. La región `us-central1` es provisional. La infraestructura y el despliegue inicial requieren una revisión explícita del plan y costos; Cloud SQL tiene costo continuo.

## Límites y seguridad

- El repositorio es público. Nunca subir secretos, claves, estado, planes, contraseñas de SQL, archivos `.tfvars` locales ni URLs firmadas. El bucket de estado y cualquier plan contienen datos potencialmente sensibles.
- Terraform crea solo la **metadata** de los secretos. Las versiones se cargan fuera de Terraform, para no introducir su contenido en el estado. Los administradores del proyecto, operadores autorizados del estado y quienes puedan desplegar código tienen acceso sensible indirecto.
- El backend privado está fuera de este repositorio y las reglas del repo prohíben copiarlo aquí. Falta acordar cómo obtenerlo de forma segura y producir una imagen combinada y reproducible con el frontend, el motor y Poppler. El workflow incluido despliega una imagen ya construida y revisada; **no la construye**.
- El backend actual firma URLs con `signBlob` usando su propia cuenta de servicio. El rol Token Creator se concede sobre esa cuenta, no sobre todo el proyecto; sigue siendo un permiso potente. Un firmante separado requiere cambios en el backend.
- El despliegue puede ejecutar código con la identidad de la app y sus secretos. Aunque no tenga permiso directo para administrar IAM, el deployer es sensible. El equipo debe revisar el digest antes de desplegar. Un escritor con acceso a `dev` puede modificar el workflow y utilizar la identidad federada.
- La instancia usa IP pública de Cloud SQL sin redes autorizadas y la conexión se hace mediante el volumen de Cloud SQL de Cloud Run, no con contraseñas o IP expuestas al navegador. Restringir las conexiones y revisar el número máximo de conexiones del backend antes de escalar.

## Requisitos previos

1. Activar facturación en el proyecto de Google Cloud elegido y confirmar región, presupuesto y permisos. Usar un proyecto de desarrollo y revisar la disponibilidad/cuota de los servicios elegidos.
2. La federación solo acepta este repositorio y organización por ID numérico, el workflow de despliegue en `dev` y eventos de push o ejecución manual. Un push a `dev` verifica la autenticación sin desplegar; el despliegue se solicita manualmente y solo desde `dev`. Sin protección de ramas ni aprobación de entorno, cualquier cuenta o GitHub App con escritura en `dev` puede modificar el workflow y usar la identidad federada. Mantener mínimos los permisos del deployer.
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
4. Construir y publicar en Artifact Registry una imagen revisada que incluya el frontend de este repo y el backend privado aprobado. Identificarla por digest SHA-256. La imagen debe escuchar en `PORT`, servir el frontend y soportar los extras PostgreSQL/GCS; verificar antes el contrato del backend.
5. Completar la configuración de OAuth para IAP del proyecto sin organización. Agregar miembros explícitos `user:` o `group:` al archivo local; poner `enable_service = true` y `image` con el digest. Ejecutar `plan`, revisar y aplicar. IAP debe quedar activo; no conceder `allUsers` ni `allAuthenticatedUsers`.
6. Añadir la URL HTTPS exacta de Cloud Run a `browser_origins`, revisar y aplicar nuevamente para habilitar CORS de subida PUT. Comprobar que las solicitudes de otros orígenes fallan. Para un dominio adicional se requiere agregar su origen exacto.
7. Poner `enable_federation = true`, importar la vinculación de Workload Identity User existente, revisar y aplicar. Verificar en el repositorio de GitHub las variables `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_DEPLOYER_SERVICE_ACCOUNT` con las salidas de Terraform. Son identificadores, no claves de cuenta de servicio. El workflow manual `Deploy reviewed image` solo acepta un digest del repositorio Artifact Registry del proyecto.

El workflow no ejecuta Terraform ni puede cambiar IAM intencionalmente. Los cambios de Terraform se planean y aplican por separado con una identidad administrativa humana. La imagen de Cloud Run es la única propiedad que Terraform ignora después del despliegue inicial, para que el workflow pueda actualizarla; comprobar su digest mediante Cloud Run al revisar cambios.

## Validación

- `terraform -chdir=infra/terraform fmt -check -recursive` y `terraform -chdir=infra/terraform validate` después de `init -backend=false`.
- Revisar el plan con el estado real y comprobar ausencia de cambios ajenos antes de cada aplicación.
- Verificar que cuentas no autorizadas y anónimos no accedan a la app, y que una identidad autorizada sí pueda. Verificar el rechazo de tokens OIDC de forks, ramas y workflows no autorizados; comprobar que el workflow autorizado puede intercambiar un token sin imprimirlo en el registro.
- Probar salud, creación de proyectos, conexión PostgreSQL, subida directa y procesamiento PDF, páginas, cantidades y persistencia tras una nueva revisión de Cloud Run. No asumir que `terraform validate` prueba estos flujos.

## Ensamblaje de la imagen

El `Dockerfile` de la raíz construye el frontend de este repo sobre una imagen privada de backend ya construida, sin copiar el código privado al repositorio. Ambos argumentos deben ser referencias inmutables con digest, revisadas por el equipo:

```sh
docker build \
  --build-arg NODE_IMAGE='IMAGEN_NODE_24@sha256:DIGEST' \
  --build-arg BACKEND_IMAGE='IMAGEN_PRIVADA_BACKEND@sha256:DIGEST' \
  -t IMAGEN_DESTINO:TAG .
```

La imagen base debe implementar el contrato descrito en el `Dockerfile`, incluyendo la ruta de archivos estáticos y la configuración por entorno. Publicar la imagen terminada en el repositorio privado de Artifact Registry y revisar su digest antes de desplegar. El acceso y la construcción de la imagen privada de backend siguen pendientes de la decisión del equipo; no configurar credenciales de repositorio privado en este repositorio.

## Adoptar los recursos de OIDC existentes

El pool `gravelworks-github`, proveedor `github`, cuenta `gravelworks-deploy` y su vinculación `roles/iam.workloadIdentityUser` se crearon con gcloud para preparar la conexión antes de habilitar facturación. La cuenta no tiene roles de proyecto ni permisos de despliegue por ahora. Las APIs IAM, IAM Credentials, STS y Cloud Resource Manager se activaron en el proyecto. Para evitar intentar recrearlos, después de configurar el backend remoto de Terraform y `dev.tfvars` con `enable_federation = true`, reemplazar `PROJECT_ID`, `PROJECT_NUMBER` y `REPOSITORY_ID` con los valores del proyecto y repositorio, e importar sus identificadores al estado antes de aplicar:

```sh
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_service_account.deployer 'projects/PROJECT_ID/serviceAccounts/gravelworks-deploy@PROJECT_ID.iam.gserviceaccount.com'
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_iam_workload_identity_pool.github 'projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github'
terraform -chdir=infra/terraform import -var-file=dev.tfvars module.app.google_iam_workload_identity_pool_provider.github 'projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github/providers/github'
terraform -chdir=infra/terraform import -var-file=dev.tfvars 'module.app.google_service_account_iam_member.github_deployer[0]' 'projects/PROJECT_ID/serviceAccounts/gravelworks-deploy@PROJECT_ID.iam.gserviceaccount.com roles/iam.workloadIdentityUser principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/gravelworks-github/attribute.repository_id/REPOSITORY_ID'
```

Revisar el plan posterior a los imports antes de aplicar; no hay claves de servicio ni valores secretos en estos identificadores. El workflow debe llegar a `dev` por el flujo de PR del equipo. La conexión se validó previamente en la rama de feature y esa excepción ya fue retirada.

El botón de ejecución manual requiere que el workflow exista también en la rama predeterminada (`main`). El chequeo automático de OIDC al hacer push en `dev` funciona antes de ese paso.

## Producción

`infra/production` utiliza el mismo módulo que desarrollo, pero con estado independiente (`gravelworks/prod`), un proyecto y bucket de estado dedicados y una cuenta de despliegue distinta por proyecto. Su proveedor OIDC acepta solo `main` y `.github/workflows/deploy-prod.yml`; no acepta tokens de `dev`. Las variables de GitHub de producción usan el prefijo `PROD_GCP_`.

Copiar `production/prod.tfvars.example` a un archivo local ignorado, configurar el proyecto y sus miembros IAP confirmados, e inicializar el backend de producción con su propio bucket privado. El pool, proveedor y cuenta de despliegue de producción se prepararon antes de habilitar facturación: importarlos a `module.app` usando los comandos de la sección anterior, con `-chdir=infra/production` y los identificadores del proyecto de producción. Activar `enable_federation` para importar la vinculación existente. Nunca reutilizar el archivo de estado de desarrollo. Revisar el plan y los costos antes de aplicar.

El primer despliegue requiere facturación, una imagen de backend autorizada, una versión del secreto de base de datos y la configuración de OAuth/IAP. El workflow de producción se ejecuta únicamente en `main`; su chequeo OIDC no despliega. La identidad no recibe permisos de despliegue hasta que Terraform configure el servicio.
