# CUB-03 — Manifiesto de antecedentes, publicación 03→04 real y resultado 1.1 en Cubicación

- **Estado:** Por revisar — agente frontend (handoff de cubicación, gaps G03, G05 y G06 del lado del navegador). No se fusiona a `dev`.
- **Rama:** `feat/cub-03-manifiesto-publicacion`, sacada de `origin/codex/local-cubicacion` (`d79e238`, con CUB-01 y CUB-02).
- **Contrato:** Takeoff `origin/claude/project-thread-73e7ox` (`0663362`): contrato 03 v1.2 (manifiesto, errores) y resultado 1.1, contrato 04 §Publicación, `routers/manifiesto.py`, `publicacion.py`, `cubicacion.py`, `study_schemas.py` y `cubicacion-result.schema.json`. Se leen, no se copian.

## Objetivo

Que la persona vea en Hojas y en Cubicación el estado real de los antecedentes según el servidor (manifiesto vivo), que una revisión nueva use ese manifiesto y pida una decisión explícita de alcance parcial cuando hay documentos que no se pueden leer, que la publicación al estudio funcione contra el backend y que el panel de trazabilidad muestre lo nuevo del resultado 1.1.

## Criterios de aceptación

- [x] `GET /cubicacion-manifest` en el panel «Antecedentes» de Hojas y en «Nueva cubicación», con consulta repetida mientras está `preparing`; «Reintentar» en un documento fallido (`POST /study/documents/{id}:retry`).
- [x] Crear revisión sin `sources`/`document_ids` cuando hay manifiesto (el servidor los deriva); `accept_partial` + `decided_by` solo si la persona elige alcance parcial; mensajes claros para 409 `manifest_preparing`, `partial_scope_required`, `manifest_stale` y 422 `invalid_scope`.
- [x] La vista de la revisión muestra el manifiesto congelado (número, sha corto, alcance parcial y quién lo decidió).
- [x] Publicación por HTTP: listar, detalle, publicar (201/200; 409 `revision_not_completed`, `study_not_imported`, `publication_superseded`, `study_revision_changed`) y adoptar `{version, reason, reviewer}`. Estado, conteos, rechazadas con motivo y propuestas retenidas con «Adoptar». Sin bandera TODO.
- [x] Tipos del resultado 03 al schema 1.1 (evidencia, partida, cobertura, `artifacts.v7`, `quality`); el panel de la partida muestra degradaciones de calidad, `cad_ref` y `calculo_ref`.
- [x] Prueba de paridad con ref por omisión en `0663362` (`project-thread-73e7ox`), extendida a publicación, manifiesto y schema 1.1.
- [x] `scripts/qa.sh completo` sin fallas nuevas (12 ajenas conocidas), lint y build; Vitest para consulta del manifiesto, alcance parcial, 409 y publicación con adopción.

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

- 2026-12-19: entrega en `feat/cub-03-manifiesto-publicacion` (`194fc17`, `fd4b591`, `29a2ddf` y este registro), con push. Sin fusionar a `dev`, sin PR ni despliegue.
  - Hecho:
    - Manifiesto (contrato 03 v1.2): `getManifest` (`GET /cubicacion-manifest`) y `retryDocument` (`POST /study/documents/{id}:retry`) en `api/cubicacion.ts`/`cubicacionHttp.ts`; la simulación arma el manifiesto vivo desde los paquetes (estados, bloqueos, `failed` por ruta «dañado/corrupto», reintento, congelado con número y sha, 409/422 como el backend). `useManifest` consulta cada 3 s mientras está `preparing`; un 404 (backend anterior a 1.2) o un manifiesto `empty` deja el plan de CUB-01 tal como estaba.
    - Hojas › Antecedentes y Nueva cubicación muestran el estado de cada documento según el manifiesto (texto elegido por estado, nunca el `reason` del servidor), hojas listas/fallidas y «Reintentar» en los fallidos. Con manifiesto, la revisión se pide sin `sources` ni `document_ids` (los deriva el servidor); mientras prepara, el botón queda deshabilitado; con documentos fallidos, no admitidos o por revisar, la persona marca «Cubicar sin estos N documentos», escribe motivo y quién decide, y recién ahí se envían `accept_partial` + `decided_by`. Mensajes por código para `manifest_preparing`, `partial_scope_required`, `manifest_stale`, `invalid_scope`, `manifest_empty` y `document_not_failed`; tras cualquiera de ellos se vuelve a pedir el manifiesto.
    - La revisión muestra su manifiesto congelado: número, sha de 7 caracteres (completo en el `title`), «Alcance completo» o «Alcance parcial» con los documentos fuera, su estado, el motivo y quién decidió.
    - Publicación 03→04 por HTTP real (`GET /study/publications`, `GET /study/publications/{id}`, `POST /cubicaciones/{rev}:publish`, `POST /study/publications/{id}/proposals/{code}:adopt`), tipos de `study_schemas.py` (`PublicationSummary`, `PublicationEntryOut`, `PublicationOut`, `ProposalAdoption`, `RevisionOut.origin_run`). Se quitó `publicationAvailable` y el `TODO(CUB-02, G06)`. Tarjeta «Estudio»: estado (publicada, bloqueada por calidad, falló) con reintento, corrida y disparador, conteos (incluye `rejected_<motivo>`), rechazadas con motivo por código y retenidas con «Revisar y adoptar», que abre la partida; en su panel «Adoptar la propuesta» envía `{version, reason, reviewer}`. Mensajes para `revision_not_completed`, `study_not_imported`, `publication_superseded`, `study_revision_changed` y `proposal_already_adopted`.
    - Resultado 1.1: tipos a mano en `api/cubicacion.ts` (no hay generador en el repo; `result.generated.ts` no existe aquí) con `document_version`, `read_event_id`, `measurement_id`, `cad_ref`, `calculo_ref`, `contributions`, `formula_expression`, `decimals`, `method`, cobertura del ledger, `artifacts.v7` y `quality`. El panel de la partida muestra «Control de calidad» (degradaciones con de → a), expresión, motor y decimales, desglose y, por evidencia, entidad CAD, cálculo V7 y trazas `med-`/`lec-`.
    - Paridad: ref por omisión `0663362` (punta de `claude/project-thread-73e7ox`). `estudioParity.test.ts` suma los 4 modelos y 2 literales de publicación y `origin_run`; `cubicacionParity.test.ts` (nuevo) compara el schema JSON 1.1 (raíz y 13 `$defs`), las interfaces TS del manifiesto en `03_cubicacion.md`, `DocState`, `PartialScope` y `CreateRevisionIn`.
  - Validación: `scripts/qa.sh completo` → typecheck ok; pruebas 3340 ok, 8 omitidas, 12 fallan: las 12 ajenas conocidas (`src/estudios/EstudiosScreen.test.tsx` 8, `src/subgerente/motor.test.ts` 4). El script se detiene ahí: `npm run lint` (sin avisos en archivos tocados) y `npm run build` (ok) se corrieron aparte. Pruebas nuevas: manifiesto en simulación y HTTP, consulta repetida hasta `ready`, alcance parcial, reintento, 409/422 del manifiesto, publicación HTTP y simulada, adopción y su conflicto, 409 de publicar, reintento de bloqueada, panel 1.1.
  - Referencia: `CLAUDE.md` sigue fijando `69819be`; este trabajo leyó `0663362` (`claude/project-thread-73e7ox`). No se editó `CLAUDE.md`: subir el commit fijado lo decide una persona.
  - Brechas:
    - En un proyecto con antecedentes, las hojas subidas a mano fuera del paquete no entran (el servidor deriva solo del manifiesto); para incluirlas habría que enviar `sources` explícitas.
    - No se usa `manifest_id` ni `:freeze` desde el navegador: se congela al crear la revisión (por eso `manifest_stale` solo puede llegar de un backend que lo use).
    - La simulación no auto-publica tras completar (el backend sí, `trigger: auto`); el `reason` de una revisión con alcance parcial se aplica igual a todos los documentos dejados fuera.
  - Visto en pantalla (simulación, `vite --mode mock`): a 1211 px, Hojas con el ZIP de prueba (6 archivos): «Preparando 1 documento» que pasó solo a listo, EST-01 dañado con error y «Reintentar» (volvió a «En cola»), fotos.rar no admitido; Nueva cubicación con «Sin leer (2)», alcance parcial con motivo y «Ana», revisión 2 con «manifiesto n.º 1 · 8ff6acf · Alcance parcial · 2 documentos quedaron fuera · decidió Ana»; publicar con una decisión previa en 1.2: «Publicada», «Propuestas 70», «Retenidas 1» con «Revisar y adoptar». A 375 px: cabecera, manifiesto y tarjeta del estudio se envuelven sin desbordar.
  - No se vio en pantalla: contra un backend real; la adopción completa, las rechazadas y la publicación bloqueada (probadas en Vitest); el panel 1.1 con datos reales (la simulación trae resultado 1.0; probado en Vitest).
