# CUB-02 — Estudio por partida en Cubicación: trazabilidad, decisiones y feedback

- **Estado:** Por revisar — agente frontend (gaps G07 y G08 del handoff de cubicación, Entrega C). No se fusiona a `dev`.
- **Rama:** `feat/cub-02-estudio`, sacada de `origin/feat/cub-01-zip-package` (`f0f94eb`).
- **Contrato:** contrato 04 (`docs/contratos/04_estudio_y_propuesta.md`, `backend/app/study_schemas.py`, `routers/study.py`) y contrato 03 1.1 de `origin/feat/049-integracion-v7` del Takeoff (`3fe906d`). Se leen, no se copian.

## Objetivo

Que dentro de Medir › Cubicación la persona revise el resultado por capítulo, vea de dónde sale cada cantidad, decida por partida (aprobación e inclusión, separadas) contra la versión vigente del estudio y corrija una variable o cantidad con motivo para pedir una revisión hija o editarla a mano, viendo después la diferencia por código.

## Criterios de aceptación

- [x] Cliente tipado del contrato 04 en `frontend/src/api/` (`estudio.ts`, `estudioHttp.ts`, `estudioMock.ts`); decimales como texto, sin pasar a número salvo para mostrar.
- [x] Verificación automática de paridad entre los tipos TS y los campos de los modelos pydantic de `study_schemas.py` en la referencia del Takeoff.
- [x] Resultado ordenado por capítulo con filtros separados: estado técnico, aprobación profesional, inclusión y falta de información.
- [x] Panel de trazabilidad por partida (reutiliza `ItemPanel`): fórmula, variables con valor, unidad y fuente, evidencia enlazada, alcance, supuestos, faltantes y dependencias. Parcial y estimada se distinguen de verificada solo con tokens existentes.
- [x] Aprobar, devolver, pedir información, incluir y excluir por partida con `POST …/study/items/{id}/decisions`, atado a la versión; un 409 `study_revision_changed` muestra un mensaje claro y recarga.
- [x] Corrección dirigida a partida o variable con motivo → revisión hija (feedback/refine del contrato 03) o edición manual; comparación por código con valor, estado, fórmula, fuentes y motivo.
- [x] Revisión vigente: persistida en el servidor si hay ruta; si no, en la URL, y anotado como brecha.
- [x] Publicación 03→04 (`proposals`, `:adopt`) aislada tras la capa de API, solo en simulación y con bandera TODO.
- [x] `scripts/qa.sh completo` sin fallas nuevas (12 ajenas conocidas en `origin/dev`), con pruebas de Vitest para cliente, filtros, decisiones y conflicto.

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

- 2026-12-19: entrega en `feat/cub-02-estudio` (`c32adc5`, `da2b36f`, `768e7df`, `e11c49c` y este registro). Sin fusionar a `dev`, sin PR ni despliegue.
  - Hecho:
    - `api/estudio.ts` (tipos espejo de `study_schemas.py`, `EstudioApi`, decimales como texto: `asDecimal` al leer y `decimalToNumber` solo para mostrar), `estudioHttp.ts` y `estudioMock.ts`, colgados de `ApiClient.estudio`. Rutas consumidas, prefijo `/api/projects/{id}/study`: `GET /items`, `GET /items/{id}/revisions`, `POST /items/{id}/decisions`, `PUT /items/{id}/quantity` (en el cliente; la UI no la usa todavía).
    - Paridad: `estudioParity.test.ts` lee `backend/app/study_schemas.py` con `git show` (por omisión `3fe906d` de `feat/049-integracion-v7`; `TAKEOFF_REF` y `TAKEOFF_DIR` lo cambian), extrae campos y literales de cada clase pydantic (con herencia) y los compara con `STUDY_FIELDS`/`STUDY_LITERALS`; `fieldsOf<T>()` no compila si falta un campo del tipo TS. 14 modelos y 3 literales iguales en `3fe906d` y en la punta de la rama. Sin el clon (CI) se omite y lo avisa.
    - Medir › Cubicación: resultado por capítulo del itemizado del estudio, unido por código (`source_item_id`, si no `id`, contra `code`), con «Sin capítulo» al final; filtros separados por estado técnico, aprobación, inclusión y «Falta información»; barra de cobertura (verificadas = medidas o calculadas). Parcial, estimada y pendiente se leen aparte: cantidad suave y en cursiva, además del badge (solo tokens existentes).
    - Panel (`ItemPanel`, reutilizado): alcance, fórmula, variables con valor, unidad y fuente enlazada a la hoja cuando la hay, supuestos, faltantes, dependencias, evidencia, y «Decisiones del estudio» (`DecisionPanel`): Aprobar, Devolver, Pedir información, Incluir, Excluir, con revisor (recordado en el navegador) y motivo, sobre `review.version`. Un 409 `study_revision_changed` muestra un mensaje propio, vuelve a pedir el estudio y conserva lo escrito; aprobar sin cantidad queda deshabilitado (y el 422 tiene mensaje).
    - G08: «Corregir» por variable guarda feedback del contrato 03 (`add_note` sobre la partida, con variable, valor nuevo, valor anterior y motivo) que entra a «Pedir revisión nueva» (hija) del flujo existente; la edición manual sigue por «Editar». La comparación con la madre suma fórmula, fuentes y el motivo (feedback incorporado) por partida.
    - Publicación 03→04 (`publishRevision`, `getPublication`, `adoptProposal`) aislada en `estudio.ts` con `TODO(CUB-02, G06)`: el cliente HTTP dice `publicationAvailable = false` y no llama; solo la simulación publica (propuestas, `held_human_revision`, adoptar).
    - Pruebas: `estudio.test.ts` (HTTP, decimales, conflicto, simulación y publicación), `estudioParity.test.ts`, `studyJoin.test.ts` (unión, capítulos, filtros, comparación, texto de variable) y `StudyReview.test.tsx` (filtros, distinción visual, aprobar e incluir por versión, pedir información, conflicto y reintento, aprobar sin cantidad, publicar, corregir variable). Se ajustó una prueba de `CubicacionScreen.test.tsx` que leía la primera fila de la tabla (ahora es la fila del capítulo).
  - Validación: `scripts/qa.sh completo` → typecheck ok; pruebas 3285 ok, 8 omitidas, 12 fallan: las mismas 12 ajenas de `origin/dev` (`src/estudios/EstudiosScreen.test.tsx` 8, `src/subgerente/motor.test.ts` 4). El script se detiene ahí, así que `npm run lint` (sin avisos nuevos) y `npm run build` (ok) se corrieron aparte.
  - Brechas:
    - Revisión vigente: no hay ruta en 03 ni en 04 para guardarla en el servidor; queda en la URL (`/cubicacion/:revisionId`), que sobrevive a la recarga. Sin la URL se abre la más reciente.
    - «Pedir información» no existe en el contrato 04: se envía `approval: devuelto` con el motivo prefijado «Pide información: ». Conviene un estado propio o una consulta (G10).
    - El contrato 03 no tiene acción por variable: la corrección viaja como nota. Conviene `edit_variable` con `{name, value, unit}`.
    - Sin publicación 03→04 en el backend, el estudio real queda en `importacion` (cantidad nula): se puede incluir o excluir, no aprobar. Las decisiones se atan a la versión del estudio, no a la revisión 03 que se mira.
    - El contrato 04 no está en el commit fijado `69819be`: se leyó de `feat/049-integracion-v7` (`3fe906d`).
  - Visto en pantalla (simulación, `vite --mode mock`): a 1211 px, tabla por capítulos con filtros y cobertura 25 de 71, publicar (71 propuestas), panel de 1.2 con alcance, fórmula, supuestos y dependencias, aprobar con revisor y motivo («Guardado en la versión 3», badge «Aprobada»). A 375 px: filtros envueltos, tabla con scroll en su caja, panel debajo de la tabla con «Aprobar» deshabilitado sin cantidad.
  - No se vio en pantalla: contra un backend real; las variables con fuente (el expediente de ejemplo no trae `formula_inputs`; está probado en Vitest); el conflicto de versión, pedir información y la comparación con fórmula y fuentes (probados en Vitest); en el teléfono el panel queda al final de la tabla larga (disposición previa, no cambiada).
