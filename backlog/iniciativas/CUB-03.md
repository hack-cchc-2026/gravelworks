# CUB-03 — Manifiesto de antecedentes, publicación 03→04 real y resultado 1.1 en Cubicación

- **Estado:** En curso — agente frontend (handoff de cubicación, gaps G03, G05 y G06 del lado del navegador). No se fusiona a `dev`.
- **Rama:** `feat/cub-03-manifiesto-publicacion`, sacada de `origin/codex/local-cubicacion` (`d79e238`, con CUB-01 y CUB-02).
- **Contrato:** Takeoff `origin/claude/project-thread-73e7ox` (`0663362`): contrato 03 v1.2 (manifiesto, errores) y resultado 1.1, contrato 04 §Publicación, `routers/manifiesto.py`, `publicacion.py`, `cubicacion.py`, `study_schemas.py` y `cubicacion-result.schema.json`. Se leen, no se copian.

## Objetivo

Que la persona vea en Hojas y en Cubicación el estado real de los antecedentes según el servidor (manifiesto vivo), que una revisión nueva use ese manifiesto y pida una decisión explícita de alcance parcial cuando hay documentos que no se pueden leer, que la publicación al estudio funcione contra el backend y que el panel de trazabilidad muestre lo nuevo del resultado 1.1.

## Criterios de aceptación

- [ ] `GET /cubicacion-manifest` en el panel «Antecedentes» de Hojas y en «Nueva cubicación», con consulta repetida mientras está `preparing`; «Reintentar» en un documento fallido (`POST /study/documents/{id}:retry`).
- [ ] Crear revisión sin `sources`/`document_ids` cuando hay manifiesto (el servidor los deriva); `accept_partial` + `decided_by` solo si la persona elige alcance parcial; mensajes claros para 409 `manifest_preparing`, `partial_scope_required`, `manifest_stale` y 422 `invalid_scope`.
- [ ] La vista de la revisión muestra el manifiesto congelado (número, sha corto, alcance parcial y quién lo decidió).
- [ ] Publicación por HTTP: listar, detalle, publicar (201/200; 409 `revision_not_completed`, `study_not_imported`, `publication_superseded`, `study_revision_changed`) y adoptar `{version, reason, reviewer}`. Estado, conteos, rechazadas con motivo y propuestas retenidas con «Adoptar». Sin bandera TODO.
- [ ] Tipos del resultado 03 al schema 1.1 (evidencia, partida, cobertura, `artifacts.v7`, `quality`); el panel de la partida muestra degradaciones de calidad, `cad_ref` y `calculo_ref`.
- [ ] Prueba de paridad con ref por omisión en `0663362` (`project-thread-73e7ox`), extendida a publicación, manifiesto y schema 1.1.
- [ ] `scripts/qa.sh completo` sin fallas nuevas (12 ajenas conocidas), lint y build; Vitest para consulta del manifiesto, alcance parcial, 409 y publicación con adopción.

## Qué no incluye

`manifest_id` explícito (se congela al crear), congelar desde Hojas, presupuesto y oferta, backend, fusionar a `dev`, PR o despliegue. No se edita el commit fijado de `CLAUDE.md` (se anota en el Registro).

## Plan

1. Tipos y cliente del manifiesto (`cubicacion.ts`, `cubicacionHttp.ts`, mock con estados y reintento); `CreateRevisionInput` 1.2.
2. `useManifest` con consulta cada 3 s mientras `preparing`; panel de antecedentes del manifiesto en Hojas con «Reintentar».
3. `SourcePicker`: con manifiesto, resumen y bloqueos; alcance parcial explícito (motivo y quién decide); mensajes por código en `errors.ts`.
4. Manifiesto congelado en `RevisionView` (`input.manifest`).
5. Publicación: tipos `PublicationSummary/Out/Entry` de `study_schemas.py`, HTTP real, mock al mismo contrato, panel con conteos, rechazos y «Adoptar» por código.
6. Resultado 1.1 en `cubicacion.ts`; `ItemPanel` con calidad, `cad_ref` y `calculo_ref`.
7. Paridad (ref nueva; pydantic de publicación y manifiesto, TS del contrato 03 y schema JSON), pruebas, qa, pantalla, push y Registro.

## Registro

_(toma, entregas y devoluciones, con fecha y commit)_
