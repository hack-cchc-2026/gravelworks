# Visión de arquitectura

## Objetivo

Servir a los miembros del equipo GravelWorks una aplicación web privada para revisar planos de construcción, medir cantidades por partida y preparar un itemizado. El acceso es para personas autorizadas del equipo; los planos y datos de proyecto no son públicos.

## Arquitectura objetivo

```text
Miembro del equipo
        │ HTTPS — identidad de Google verificada por IAP
        ▼
Cloud Run — una aplicación del mismo origen
  ├── Frontend React (interfaz y visor de planos)
  ├── API FastAPI
  ├── Motor de cubicación (cantidades calculadas en backend)
  └── Poppler (herramientas de procesamiento PDF)
        ├── Cloud SQL for PostgreSQL — datos de aplicación
        └── Cloud Storage privado — PDFs originales y páginas/imágenes

Navegador ── URL de subida firmada ──► Cloud Storage privado
```

### Componentes y responsabilidades

- **IAP (Identity-Aware Proxy):** autentica y autoriza a los miembros del equipo antes de que lleguen a la aplicación. Cloud Run no debe exponerse como una aplicación anónima.
- **Cloud Run:** ejecuta un contenedor de mismo origen. El frontend sirve la interfaz; las rutas relativas `/api/...` llegan a FastAPI sin necesitar CORS para las llamadas de aplicación. El proceso combina FastAPI, el build React, las herramientas PDF y el motor de cantidades.
- **Frontend React:** permite seleccionar proyectos y láminas, fijar escala, dibujar mediciones y revisar resultados. Presenta resultados calculados por el servidor; no es fuente de verdad para las cantidades.
- **API FastAPI y motor de cubicación:** validan operaciones y calculan cantidades desde la escala, geometría y partidas del proyecto. El motor es responsabilidad del backend para que los resultados sean consistentes y verificables.
- **Poppler:** proporciona utilidades de conversión/renderizado para procesar documentos PDF y obtener páginas o imágenes utilizables por el visor.
- **Cloud SQL for PostgreSQL:** persiste los datos estructurados de aplicación, tales como proyectos, láminas, revisiones, escalas y mediciones.
- **Cloud Storage privado:** almacena PDFs y derivados como páginas renderizadas e imágenes. El navegador carga archivos directamente mediante URL firmada de corta duración; el API autoriza la operación y emite la URL, evitando enrutar el contenido pesado del archivo a través del contenedor.

## Flujos principales

### Acceso y uso de la aplicación

1. La persona abre la URL HTTPS del servicio.
2. IAP exige una identidad Google autorizada y permite el acceso.
3. El navegador descarga la aplicación React desde Cloud Run.
4. Las solicitudes de aplicación van al API FastAPI bajo el mismo origen.
5. El API lee o actualiza datos estructurados en PostgreSQL y usa el almacenamiento de objetos cuando corresponde.
6. Las cantidades se calculan en el backend y se devuelven al cliente para su visualización y revisión.

### Carga y procesamiento de un plano

1. El navegador solicita al API iniciar una carga para un archivo autorizado.
2. El API verifica el contexto del proyecto y emite una URL firmada de alcance limitado para subir a Cloud Storage.
3. El navegador envía el archivo directamente a la URL firmada. El bucket sigue privado; la firma da acceso temporal a la operación concreta.
4. El API registra los metadatos del archivo en PostgreSQL y el servicio procesa el PDF con las herramientas disponibles, almacenando páginas o imágenes derivadas en Cloud Storage.
5. El navegador consulta los metadatos y presenta el plano y sus derivados.

La URL firmada debe ser temporal y limitar método, objeto y tipo de operación según las capacidades de la plataforma. No registrar la URL ni tratarla como credencial de larga duración. CORS del bucket debe permitir únicamente los orígenes HTTPS exactos de la aplicación y el método de carga requerido.

## Límites de confianza y protección de datos

- IAP protege el punto de entrada de la aplicación. El bucket permanece privado; una URL firmada solo concede acceso temporal y acotado.
- Cloud Run accede a Cloud SQL mediante la integración de conexión de Cloud Run/Cloud SQL, no desde el navegador. Las credenciales se suministran al servicio mediante Secret Manager, nunca en el frontend ni en el repositorio.
- El servicio usa una cuenta de ejecución dedicada con permisos mínimos sobre la base de datos, el bucket y los secretos que necesite.
- Los archivos de planos y sus URLs firmadas son datos sensibles del proyecto: no deben incluirse en logs, repositorio público, capturas de CI ni informes.
- Las llamadas del navegador al API son del mismo origen. Las cargas firmadas a Cloud Storage son una excepción de origen controlada por CORS; CORS no sustituye autorización ni IAM.
- Terraform describe infraestructura, no contiene valores de secretos ni archivos de planos. Los cambios de infraestructura y los costos asociados requieren revisar el plan antes de aplicar.

## Estado actual y evolución

Esta página describe la **visión objetivo**, no una afirmación de que cada componente ya esté disponible en el entorno desplegado. La infraestructura Terraform prepara Cloud Run, IAP, Cloud SQL PostgreSQL y un bucket privado. Sin embargo, la documentación de infraestructura indica que la imagen de backend desplegada actualmente es un placeholder: sirve el frontend, expone salud y no persiste proyectos ni integra todavía PostgreSQL, Cloud Storage, carga firmada o el motor de cantidades. Poppler está incluido en el contenedor, pero por sí solo no implementa el flujo completo de procesamiento.

Por lo tanto, los flujos de carga, procesamiento y cubicación descritos arriba son contratos de diseño y objetivos por implementar/verificar de extremo a extremo. Antes de usar datos reales, deben estar implementadas las autorizaciones del API, las migraciones y persistencia, la emisión segura de URLs firmadas, el procesamiento de documentos, las políticas de retención y los controles operativos. La aplicación no debe presentarse como lista para planos reales hasta validar estos flujos en un entorno autorizado.

## Fuera de alcance de esta vista

- Detalles de esquema SQL, endpoints y formatos de los archivos; se documentan junto a sus contratos.
- Diseño de red y dimensionamiento operativo específicos de cada entorno.
- Flujos de construcción CAD/DWG anteriores a la carga del PDF; ver la documentación del servicio CAD.
- Configuración paso a paso de Terraform y CI/CD; ver [Infraestructura](../infra/README.md).
