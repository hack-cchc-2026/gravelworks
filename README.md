# GravelWorks

Proyecto del equipo GravelWorks para el Hack 2026 CChC, en el track de desarrollo de proyectos.

Estamos haciendo una app para cubicar planos. Cargas una lámina, fijas la escala y mides por partida. Las cantidades quedan en el itemizado. Si el asistente propone una medición, puedes revisarla en el plano antes de usarla.

## Correr en local

Con Node.js 22:

```sh
cd frontend
npm ci
npm run dev:mock
```

Abre [localhost:5173](http://localhost:5173) y entra a **Sede vecinal Pudahuel**. Son datos de ejemplo: no necesitas backend ni credenciales, y los cambios del modo mock se pierden al recargar.

## Más info

- [Demo](docs/demo.md)
- [Conversión de DWG a PDF](services/cad/README.md)
- [Visión de arquitectura](docs/architecture.md)
- [Infraestructura](infra/README.md)
- [Tablero](backlog/TABLERO.md)

Para contribuir, saca una rama desde `dev` y abre el PR contra `dev`. Desde la raíz, con las dependencias instaladas:

```sh
VITE_API_MOCK=1 bash scripts/qa.sh completo
```

Como el repo es público, no subas credenciales ni planos o presupuestos privados.
