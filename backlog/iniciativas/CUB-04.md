# CUB-04 — `dev` en verde: qa local sin fallas y despliegue a gravelworks-dev

- **Estado:** Por revisar — agente de integración.
- **Rama:** `fix/cub-04-dev-green`, sacada de `origin/dev` (`282c32a`).

## Objetivo

Que `scripts/qa.sh completo` pase igual en local que en la CI, y que la fusión de `codex/local-cubicacion` a `dev` despliegue a gravelworks-dev con el pipeline en verde.

## Criterios de aceptación

- [x] Las 12 fallas de `EstudiosScreen.test.tsx` (8) y `subgerente/motor.test.ts` (4) explicadas y corregidas.
- [x] `scripts/qa.sh completo` en verde sin variables de entorno, y las pruebas en verde con `VITE_API_MOCK=1` (como la CI).
- [x] Prueba de fusión con `origin/codex/local-cubicacion` sin conflictos.

## Qué no incluye

`deploy-prod.yml`, `terraform-prod.yml`, `main` ni producción. `frontend/src/cubicacion/`, `src/api/`, `src/upload/`, `ProjectDetailScreen.tsx`.

## Plan

1. Leer los flujos de `dev` (`deploy.yml`, `qa.yml`, `terraform.yml`, `backend-infra.yml`) y las últimas corridas.
2. Reproducir las 12 fallas y aislar la causa (prueba, producto o zona horaria).
3. Corregir en las pruebas o en el producto, lo mínimo.
4. `scripts/qa.sh completo`; prueba de fusión con `codex/local-cubicacion` y qa sobre el árbol fusionado.
5. Fusionar a `dev` solo con qa en verde y seguir las corridas.

## Registro

- Causa: las dos suites leen los proyectos de ejemplo, que la app siembra solo con la API simulada (`IS_MOCK`, `VITE_API_MOCK=1`). La CI exporta esa variable en `qa.yml`; una corrida local sin ella deja las listas vacías. No es un error del producto ni de zona horaria (con `TZ=UTC` fallan igual; con `VITE_API_MOCK=1` pasan).
- Arreglo: cada suite fija `VITE_API_MOCK=1` con `vi.stubEnv` dentro de `vi.hoisted`, antes de que se evalúe `IS_MOCK`.
- `codex/local-cubicacion` ya estaba fusionada en `origin/dev` (`282c32a`) y su despliegue (corrida 50567975466) salió en verde.
