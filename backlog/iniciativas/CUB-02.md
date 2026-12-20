# CUB-02 — Estudio por partida en Cubicación: trazabilidad, decisiones y feedback

- **Estado:** En curso — agente frontend (gaps G07 y G08 del handoff de cubicación, Entrega C). No se fusiona a `dev`.
- **Rama:** `feat/cub-02-estudio`, sacada de `origin/feat/cub-01-zip-package` (`f0f94eb`).
- **Contrato:** contrato 04 (`docs/contratos/04_estudio_y_propuesta.md`, `backend/app/study_schemas.py`, `routers/study.py`) y contrato 03 1.1 de `origin/feat/049-integracion-v7` del Takeoff (`3fe906d`). Se leen, no se copian.

## Objetivo

Que dentro de Medir › Cubicación la persona revise el resultado por capítulo, vea de dónde sale cada cantidad, decida por partida (aprobación e inclusión, separadas) contra la versión vigente del estudio y corrija una variable o cantidad con motivo para pedir una revisión hija o editarla a mano, viendo después la diferencia por código.

## Criterios de aceptación

- [ ] Cliente tipado del contrato 04 en `frontend/src/api/` (`estudio.ts`, `estudioHttp.ts`, `estudioMock.ts`); decimales como texto, sin pasar a número salvo para mostrar.
- [ ] Verificación automática de paridad entre los tipos TS y los campos de los modelos pydantic de `study_schemas.py` en la referencia del Takeoff.
- [ ] Resultado ordenado por capítulo con filtros separados: estado técnico, aprobación profesional, inclusión y falta de información.
- [ ] Panel de trazabilidad por partida (reutiliza `ItemPanel`): fórmula, variables con valor, unidad y fuente, evidencia enlazada, alcance, supuestos, faltantes y dependencias. Parcial y estimada se distinguen de verificada solo con tokens existentes.
- [ ] Aprobar, devolver, pedir información, incluir y excluir por partida con `POST …/study/items/{id}/decisions`, atado a la versión; un 409 `study_revision_changed` muestra un mensaje claro y recarga.
- [ ] Corrección dirigida a partida o variable con motivo → revisión hija (feedback/refine del contrato 03) o edición manual; comparación por código con valor, estado, fórmula, fuentes y motivo.
- [ ] Revisión vigente: persistida en el servidor si hay ruta; si no, en la URL, y anotado como brecha.
- [ ] Publicación 03→04 (`proposals`, `:adopt`) aislada tras la capa de API, solo en simulación y con bandera TODO.
- [ ] `scripts/qa.sh completo` sin fallas nuevas (12 ajenas conocidas en `origin/dev`), con pruebas de Vitest para cliente, filtros, decisiones y conflicto.

## Qué no incluye

Presupuesto, PU y oferta (G11), bandeja de preguntas y escenarios (G10), backend de publicación (G06), fusionar a `dev`, PR o despliegue.

## Plan

1. `api/estudio.ts` (tipos espejo de `study_schemas.py`, `EstudioApi`), `estudioHttp.ts`, `estudioMock.ts`; colgar de `ApiClient.estudio`.
2. Paridad: `scripts/check-study-parity.mjs` extrae campos pydantic de la ref del Takeoff y los compara con un manifiesto de campos exportado por `estudio.ts`; prueba Vitest sobre el manifiesto.
3. `cubicacion/studyJoin.ts`: une partidas 03 con el estudio 04 por código, ordena por capítulo y filtra.
4. `RevisionView`: tabla por capítulo con filtros y badges de decisión; `ItemPanel` suma variables con fuente, dependencias y bloque de decisiones.
5. `DecisionForm` + `useStudyDecision` con conflicto de versión (mensaje y refetch).
6. Corrección de variable (feedback `add_note` dirigido) y `compare.ts` con fórmula, fuentes y motivo.
7. Publicación aislada (`publicationAvailable=false` en HTTP), pruebas, qa completo, revisión en pantalla, push y Registro.

## Registro

_(toma, entregas y devoluciones, con fecha y commit)_
