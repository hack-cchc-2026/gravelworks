# CUB-01 — Paquete ZIP en «Subir planos» y fuentes automáticas en Cubicación

- **Estado:** Por revisar — agente integrador frontend/gateway (gaps G01/G02 del handoff de cubicación). No fusionada a `dev`.
- **Rama:** `feat/cub-01-zip-package`, sacada de `origin/dev` (`500b2aa`)
- **Origen:** prototipo `e1f5327` de `origin/codex/local-cubicacion`; endpoints del Takeoff en `origin/codex/local-cubicacion` (`613cd1f`), que se integran en `feat/049-integracion-v7`.

## Objetivo

Que la persona suba **una vez** el ZIP con los antecedentes desde el botón existente «Subir planos», vea qué quedó preparado y qué no (con el estado que guarda el backend, también al recargar) y pida la cubicación sin elegir plano por plano.

## Criterios de aceptación

- [x] «Subir planos» acepta un `.zip` junto con PDF, JPG, PNG y DWG, sin confirmaciones por archivo.
- [x] Tras subirlo, en Hojas aparece el paquete con cada documento: nombre, disciplina o tipo, versión y estado de preparación, incluidos los dudosos, los fallidos y los que el agente aún no puede leer.
- [x] Ese listado sale del backend (`GET …/study/archives` y `GET …/cubicacion-sources`), no de un store local: sigue ahí al recargar.
- [x] Ningún documento se descarta en silencio: todo miembro del paquete aparece como incluido o excluido, con su motivo.
- [x] Cubicación arma sola las fuentes con lo listo y muestra qué entra, qué queda fuera y por qué; si hay documentos procesándose, pedirla sin ellos es una decisión explícita.
- [x] Las formas HTTP nuevas quedan aisladas en `frontend/src/api/`; ningún texto del servidor se muestra a la persona.
- [ ] `scripts/qa.sh completo` en verde (ver Registro: 12 pruebas ajenas ya fallan en `origin/dev`), con pruebas de Vitest para el ZIP y la selección de fuentes.

## Qué no incluye

Corregir la clasificación de un documento desde Hojas, ver el original, añadir documentos sueltos al paquete, el cálculo V7 y la publicación en el estudio (G03–G06). No se fusiona a `dev`.

## Plan

1. Contrato del paquete en `api/expediente.ts` (tipos + interfaz), `expedienteHttp.ts` (rutas del prototipo) y `expedienteMock.ts` (lee el índice real del ZIP).
2. `validateFile` y `UploadDialog` aceptan ZIP; `ProjectDetailScreen` lo manda a `archives:prepare` en vez de la cola de PDF.
3. Panel «Antecedentes» en Hojas, con estado derivado por documento (`cubicacion/packagePlan.ts`).
4. `SourcePicker` usa el mismo plan: incluidos/excluidos con motivo, envío de `sources` + `document_ids`.
5. Pruebas: validación ZIP, HTTP, plan de fuentes, flujo de subida y Cubicación. Gateway: ya reenvía todo `/api`; solo verificar.
6. `scripts/qa.sh completo`, push de la rama y registro.

## Registro

_(toma, entregas y devoluciones, con fecha y commit)_

- 2026-12-19: entrega en `feat/cub-01-zip-package` (`8255e34`, `1056706`, merge de `origin/dev` `eb177ea` en `41d0d7a`).
  - Hecho:
    - `api/expediente.ts` (tipos y `ExpedienteApi`), `expedienteHttp.ts` y `expedienteMock.ts`, colgados de `ApiClient.expediente`. Rutas del prototipo del Takeoff (`613cd1f`): `POST …/study/archives:prepare` (multipart, campo `file`), `GET …/study/archives`, `GET …/study/items` (solo se cuentan). Un 404 de esas rutas se lee como «sin paquete», para seguir funcionando con el Takeoff de `dev`.
    - Los `unavailable[].reason` del servidor no se muestran: se mapean a un tipo por su forma y el texto va a la consola. `invalid_study` tiene mensaje propio en `errors.ts`.
    - «Subir planos» acepta `.zip` (validación y textos de `e1f5327`); el ZIP no pasa por la cola de PDF y se prepara entero, sin preguntas por archivo.
    - Hojas: panel «Antecedentes» por paquete, con nombre, disciplina/tipo, versión (Rev. del plano procesado o fecha del paquete) y estado; también dudosos, pendientes, descartados, fallidos, en proceso, no legibles y reemplazados por un paquete más nuevo. Sale de `archives` + `cubicacion-sources`; pregunta de nuevo cada 3 s mientras algo se procesa.
    - Cubicación: `planPackage` decide solo las fuentes (planos como `drawing`, el resto como `supporting_document`, un itemizado como máximo) y los `document_ids` (DXF, DOCX, TXT, MD, JSON, CSV). Muestra «Incluidos», el itemizado y «Fuera de la cubicación» con el motivo de cada uno. Con documentos en preparación, el botón dice «Pedir cubicación sin …»: es una decisión explícita.
    - `RevisionView` reenvía `document_ids` al refinar (del prototipo).
    - Gateway: sin cambios; `backend/app/main.py` ya reenvía todo `/api/*` y Vite lo proxya en local.
    - Pruebas: `packagePlan.test.ts`, `api/expediente.test.ts` (HTTP, mapeo, lector de ZIP, simulación), ZIP en `validateFile.test.ts`, dos flujos en `ProjectDetailScreen.test.tsx` (ZIP y error) y dos en `CubicacionScreen.test.tsx` (fuentes automáticas y paquete).
  - Validación: `scripts/qa.sh completo` → typecheck ok; pruebas 3238 ok, 8 omitidas, 12 fallan en `src/estudios/EstudiosScreen.test.tsx` (8) y `src/subgerente/motor.test.ts` (4). Esas 12 fallan igual en `origin/dev` sin este cambio (comprobado con los cambios guardados aparte); no son de esta iniciativa. Lint (`npm run lint`) sin errores ni advertencias nuevas; `npm run build` ok.
  - Falta:
    - Probar contra el Takeoff real de `feat/049-integracion-v7` cuando esté: las formas son las del prototipo y pueden cambiar.
    - El contrato fijado (`69819be`) no tiene estas rutas: hay que subir el commit fijado cuando se integren.
    - Límite de tamaño: el ZIP va por el gateway en Cloud Run (32 MiB por pedido en HTTP/1); el ZIP de Los Aromos u otros mayores pueden necesitar subida firmada a Cloud Storage.
    - Corregir la clasificación desde Hojas, ver el original y añadir documentos sueltos (pantalla 1 del handoff) no se hizo.
    - Dejar la fila en el tablero de `dev`: no se tocó `dev` por instrucción.
  - Visto en pantalla (simulación, `npm run dev:mock`, 1211 px): subir un ZIP de 6 miembros en Sede vecinal Pudahuel muestra la nota y el panel «Antecedentes»; Cubicación nueva dice «18 documentos», el itemizado y 5 fuera con su motivo.
  - No se vio en pantalla: el flujo contra un backend real, el procesamiento que pasa de «Procesando» a «Listo», la recarga real del navegador (la simulación vive en memoria; la recarga se probó en Vitest), el teléfono y el modo oscuro.
