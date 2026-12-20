# CUB-01 — Paquete ZIP en «Subir planos» y fuentes automáticas en Cubicación

- **Estado:** En curso — agente integrador frontend/gateway (gaps G01/G02 del handoff de cubicación)
- **Rama:** `feat/cub-01-zip-package`, sacada de `origin/dev` (`500b2aa`)
- **Origen:** prototipo `e1f5327` de `origin/codex/local-cubicacion`; endpoints del Takeoff en `origin/codex/local-cubicacion` (`613cd1f`), que se integran en `feat/049-integracion-v7`.

## Objetivo

Que la persona suba **una vez** el ZIP con los antecedentes desde el botón existente «Subir planos», vea qué quedó preparado y qué no (con el estado que guarda el backend, también al recargar) y pida la cubicación sin elegir plano por plano.

## Criterios de aceptación

- [ ] «Subir planos» acepta un `.zip` junto con PDF, JPG, PNG y DWG, sin confirmaciones por archivo.
- [ ] Tras subirlo, en Hojas aparece el paquete con cada documento: nombre, disciplina o tipo, versión y estado de preparación, incluidos los dudosos, los fallidos y los que el agente aún no puede leer.
- [ ] Ese listado sale del backend (`GET …/study/archives` y `GET …/cubicacion-sources`), no de un store local: sigue ahí al recargar.
- [ ] Ningún documento se descarta en silencio: todo miembro del paquete aparece como incluido o excluido, con su motivo.
- [ ] Cubicación arma sola las fuentes con lo listo y muestra qué entra, qué queda fuera y por qué; si hay documentos procesándose, pedirla sin ellos es una decisión explícita.
- [ ] Las formas HTTP nuevas quedan aisladas en `frontend/src/api/`; ningún texto del servidor se muestra a la persona.
- [ ] `scripts/qa.sh completo` en verde, con pruebas de Vitest para el ZIP y la selección de fuentes.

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
