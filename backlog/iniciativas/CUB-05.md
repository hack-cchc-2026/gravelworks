# CUB-05 — Propuesta: presupuesto del estudio desde el backend

- **Estado:** Por revisar — sesión Claude de Roberto (PR contra `dev`, sin fusionar).
- **Rama:** `claude/project-thread-ceoj4m`, sacada de `origin/dev` (`657f0f9`).

## Objetivo

Que el paquete de la licitación termine en un itemizado valorizado en Excel desde la app: el front lee y guarda el presupuesto de trabajo del estudio (`GET`/`PUT /study/budget`), asigna PU por partida, descarga `budget.xlsx`, llena la plantilla del mandante (`budget:fill-template`) y cierra la oferta (`POST /offers`, `GET /offers/{id}` y su Excel). Contrato: `docs/contratos/03_estudio_y_propuesta.md` de `gravelworks-takeoff` (`dev`, `5ec8244`).

## Criterios de aceptación

- [x] Pestaña «Propuesta» en Presupuestar: todas las partidas del estudio, nunca se ocultan filas, con cantidad, estado, evidencia, aprobación, inclusión, PU y subtotal.
- [x] Sin cantidad se ve «pendiente»; sin PU o sin total se ve «—», nunca 0.
- [x] Crear el presupuesto (moneda, GG, utilidad, IVA), guardar con su versión y avisar si cambió (409).
- [x] PU por partida: elegir del catálogo de la misma unidad o ingresar uno nuevo (se importa al catálogo y se selecciona).
- [x] Descargar el Excel del presupuesto, llenar la plantilla del mandante y cerrar la oferta con su Excel.
- [x] El texto del servidor no se muestra: los motivos de cada fila se eligen en el cliente.
- [x] Pruebas de la capa HTTP, de la simulación y de la pantalla; `scripts/qa.sh completo` en verde.

## Qué no incluye

La previsualización V7 (`inventory:preview` y `inventory:preview-cad`): el backend exige filas de inventario que solo produce el agente y no expone. Queda a decisión de Roberto. No toca el `Presupuesto` local (APU), la infraestructura ni el backend.

## Plan

1. `src/api/propuesta.ts` (tipos y errores), `propuestaHttp.ts`, `propuestaMock.ts`; sumarlos a `ApiClient`.
2. `src/propuesta/PropuestaScreen.tsx` con su ruta `propuesta` y la pestaña en `stages.ts`.
3. Mensajes por `code` en `errors.ts` (`budget_version_changed`, `offer_incomplete`, `offer_request_reused`, `price_catalog_changed`).
4. Pruebas: HTTP con `fetch` falso, simulación y pantalla con la simulación.
5. Verificar contra el backend local con el dataset A y `scripts/qa.sh completo`.

## Registro

- Hecho: `src/api/propuesta*.ts` (tipos, HTTP y simulación), pestaña «Propuesta» en Presupuestar (`src/propuesta/`), agente de la vista (`assistant/views/propuesta.ts`) y mensajes por `code` en `errors.ts`.
- Verificado contra el backend local (`gravelworks-takeoff` `dev` `5ec8244`, SQLite) con el ZIP del dataset A: 71 partidas importadas; con tres partidas medidas, aprobadas e incluidas (sembradas por API) y el resto excluidas, se creó el presupuesto en UF, se ingresaron 3 PU, se descargó `presupuesto.xlsx` (4 hojas), se llenó el itemizado del mandante (`plantilla-completada.xlsx`, con cantidades y PU en la hoja «Presupuesto») y se cerró la oferta. Capturas revisadas a 1500 px.
- La plantilla en CLP sobre un itemizado en UF la rechaza el backend (422): la app lo explica sin mostrar el texto del servidor.
- `scripts/qa.sh completo` en verde (3373 pruebas).
- Falta: la previsualización V7 (`inventory:preview` y `:preview-cad`) queda para otro PR, por decisión de Roberto: el backend exige filas de inventario que solo produce el agente. Las cantidades llegan por la corrida del agente y su publicación en el estudio.
- No se vio en pantalla: el ancho de teléfono ni el modo oscuro; el agente de la vista solo con pruebas.
- Sin paquetes nuevos.
