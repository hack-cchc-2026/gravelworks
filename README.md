# GravelWorks

Repositorio del equipo **GravelWorks** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para el desarrollo del proyecto.

## Qué resuelve

Los equipos de estudio de propuestas de una constructora miden las partidas desde planos, cruzan esas mediciones con especificaciones y consolidan cantidades para cotizar. Cada revisión del plano obliga a volver a comprobar qué se midió y qué cambió.

GravelWorks reúne ese trabajo en un proyecto: permite cargar planos, calibrar la escala, marcar longitudes, áreas o conteos por partida y revisar las cantidades en un itemizado. El asistente puede proponer mediciones a partir del plano; la persona que estudia la propuesta valida la escala y revisa las marcas antes de usar las cantidades.

## Demo local sin credenciales

Requiere **Node.js 22** y npm, como el flujo de integración continua.

```sh
cd frontend
npm ci
npm run dev:mock
```

Abre [http://localhost:5173](http://localhost:5173) y elige un proyecto de ejemplo, como **Sede vecinal Pudahuel**. El modo de simulación usa datos de ejemplo en memoria: no necesita el backend ni credenciales. No valida el procesamiento real de planos, y los cambios en la API simulada no se conservan al recargar.

- [Guion y comprobaciones de la demo](docs/demo.md)
- [Servicio CAD: conversión opcional de DWG a PDF](services/cad/README.md)
- [Infraestructura y despliegue](infra/README.md)
- [Tablero de trabajo](backlog/TABLERO.md)

## Repositorio y verificación

`frontend/` contiene la interfaz de React y el cliente de API; el backend de producción se gestiona por separado y no está incluido en este repositorio. `services/cad/` contiene el conversor opcional y `infra/` la configuración de despliegue.

Tras instalar las dependencias del frontend, desde la raíz:

```sh
VITE_API_MOCK=1 bash scripts/qa.sh completo
```

Trabaja en una rama `feat/…` creada desde `dev` y abre el PR hacia `dev`. El repositorio es público: no subas credenciales, archivos de entorno locales, planos confidenciales ni presupuestos de terceros.
