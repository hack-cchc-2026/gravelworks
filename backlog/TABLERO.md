# Tablero

Backlog del equipo GravelWorks en el Hack 2026 CChC. Por ahora cubre la pista del frontend; las otras pistas suman aquí sus iniciativas.

Estados: **Lista** → **En curso** → **Por revisar** → **Hecha**, o **Bloqueada**. Quien toma una iniciativa cambia su fila a «En curso — <persona o sesión>» con un commit chico en `dev`. La da por hecha una persona, no el agente.

## Historias de usuario

Viven como issues de GitHub, con sus criterios de aceptación.

| Feature | Historia | Prioridad | Iniciativas del frontend |
|---|---|---|---|
| F-01 Planos en la app | [HU-01: Subir un PDF de planos y ver sus hojas listas para abrir](https://github.com/hack-cchc-2026/gravelworks/issues/1) | Must | FE-03 |
| F-01 Planos en la app | [HU-02: Cargar los planos del set de validación con un comando](https://github.com/hack-cchc-2026/gravelworks/issues/2) | Must | — |
| F-02 Visor y escala | [HU-03: Hacer zoom y moverme por un plano grande con fluidez](https://github.com/hack-cchc-2026/gravelworks/issues/3) | Must | FE-04 |
| F-02 Visor y escala | [HU-04: Fijar la escala de la hoja con una escala conocida o calibrando sobre una cota](https://github.com/hack-cchc-2026/gravelworks/issues/4) | Must | FE-05 |
| F-02 Visor y escala | [HU-05: Que la app me sugiera la escala leyendo el rótulo del plano](https://github.com/hack-cchc-2026/gravelworks/issues/5) | Should | — |
| F-03 Medición manual | [HU-06: Crear partidas con su tipo, color, dimensiones y cantidades](https://github.com/hack-cchc-2026/gravelworks/issues/6) | Must | FE-06 |
| F-03 Medición manual | [HU-07: Medir líneas en cadena y conteos haciendo clic](https://github.com/hack-cchc-2026/gravelworks/issues/7) | Must | FE-07 |
| F-03 Medición manual | [HU-08: Medir áreas y descontar huecos](https://github.com/hack-cchc-2026/gravelworks/issues/8) | Must | FE-08 |
| F-03 Medición manual | [HU-09: Corregir lo que medí moviendo formas, vértices o curvando tramos](https://github.com/hack-cchc-2026/gravelworks/issues/9) | Should | FE-11 |
| F-04 Cantidades confiables | [HU-10: Que las cantidades sean exactas y verificables](https://github.com/hack-cchc-2026/gravelworks/issues/10) | Must | — |
| F-04 Cantidades confiables | [HU-11: Comparar lo medido en la app contra cantidades conocidas de planos reales](https://github.com/hack-cchc-2026/gravelworks/issues/11) | Must | — |
| F-05 Reportes | [HU-12: Exportar las cantidades a CSV y Excel, y la hoja con sus mediciones a PDF](https://github.com/hack-cchc-2026/gravelworks/issues/12) | Must | FE-09 |
| F-06 Asistente de cubicación con IA | [HU-13: Pedirle al asistente en lenguaje natural que cree partidas y mida una hoja](https://github.com/hack-cchc-2026/gravelworks/issues/13) | Should | FE-10 |
| F-06 Asistente de cubicación con IA | [HU-14: Deshacer de una vez todo lo que hizo el asistente en un turno](https://github.com/hack-cchc-2026/gravelworks/issues/14) | Should | FE-10 |
| F-06 Asistente de cubicación con IA | [HU-15: Saber qué tan preciso es el asistente en planos reales](https://github.com/hack-cchc-2026/gravelworks/issues/15) | Should | — |
| F-06 Asistente de cubicación con IA | [HU-16: Que el asistente cubique una hoja civil con las partidas típicas](https://github.com/hack-cchc-2026/gravelworks/issues/16) | Could | — |
| F-07 Plataforma, calidad y demo | [HU-17: Integración continua, una metodología común y un entorno reproducible](https://github.com/hack-cchc-2026/gravelworks/issues/17) | Must | FE-00, FE-13 |
| F-07 Plataforma, calidad y demo | [HU-18: Una demo pulida corriendo en una dirección accesible](https://github.com/hack-cchc-2026/gravelworks/issues/18) | Must | FE-13 |
| F-05 Reportes | [HU-19: Ver el itemizado con precio unitario y costo directo](https://github.com/hack-cchc-2026/gravelworks/issues/19) | Must | FE-14 |
| F-04 Cantidades confiables | [HU-20: Comparar dos versiones de una lámina y ver cuánto cambió cada partida](https://github.com/hack-cchc-2026/gravelworks/issues/20) | Could | FE-15 |
| F-02 Visor y escala | [HU-21: Más área para el plano y el asistente como columna fija](https://github.com/hack-cchc-2026/gravelworks/issues/22) | Should | FE-22 |
| F-07 Plataforma, calidad y demo | [HU-22: Ayuda por vista y buscador en la cabecera](https://github.com/hack-cchc-2026/gravelworks/issues/23) | Should | FE-23 |
| F-04 Cantidades confiables | [HU-23: Ver la lista de pendientes y consultas para el mandante](https://github.com/hack-cchc-2026/gravelworks/issues/25) | Should | FE-16 |
| F-05 Reportes | [HU-24: Ver en 3D lo cubicado y exportarlo como modelo IFC](https://github.com/hack-cchc-2026/gravelworks/issues/26) | Should | FE-17, FE-20 |
| F-05 Reportes | [HU-25: Ver el listado de materiales de la obra](https://github.com/hack-cchc-2026/gravelworks/issues/27) | Could | FE-18 |
| F-05 Reportes | [HU-26: Cargar el itemizado de la licitación y completarlo con lo cubicado](https://github.com/hack-cchc-2026/gravelworks/issues/28) | Could | FE-19 |
| F-05 Reportes | [HU-27: Llevar la cubicación a AutoCAD](https://github.com/hack-cchc-2026/gravelworks/issues/29) | Could | FE-21 |

Recorrido de la demo: crear un proyecto → subir un plano → fijar la escala → medir líneas, conteos y áreas → pedirle al asistente que mida → ver el itemizado con costo directo → exportar el paquete de la propuesta.

## Frontend

| Iniciativa | Título | Historia | Depende de | Horas | Estado | Commit / informe |
|---|---|---|---|---|---|---|
| [FE-00](iniciativas/FE-00.md) | Arranque del repo | [HU-17](https://github.com/hack-cchc-2026/gravelworks/issues/17) | — | 0,5 | Por revisar | `379118b` |
| [FE-01](iniciativas/FE-01.md) | Base del frontend | [HU-01](https://github.com/hack-cchc-2026/gravelworks/issues/1) | FE-00 | 1,5 | Por revisar | `674f2ad` |
| [FE-02](iniciativas/FE-02.md) | Sesión con Firebase Authentication | [HU-18](https://github.com/hack-cchc-2026/gravelworks/issues/18) | FE-01 | 1,5 | Cortada | arquitectura de la referencia: acceso por IAP |
| [FE-03](iniciativas/FE-03.md) | Proyectos, hojas y subida en tres pasos | [HU-01](https://github.com/hack-cchc-2026/gravelworks/issues/1) | FE-01 | 2 | Por revisar | `a5d65ee` |
| [FE-04](iniciativas/FE-04.md) | Visor del plano en Konva | [HU-03](https://github.com/hack-cchc-2026/gravelworks/issues/3) | FE-01 | 2 | Por revisar | `c8cd560` |
| [FE-05](iniciativas/FE-05.md) | Escala: escalas conocidas y calibración | [HU-04](https://github.com/hack-cchc-2026/gravelworks/issues/4) | FE-04 | 2 | Por revisar | `39a2812` |
| [FE-06](iniciativas/FE-06.md) | Partidas: panel, editor y totales en vivo | [HU-06](https://github.com/hack-cchc-2026/gravelworks/issues/6) | FE-01 | 2 | Por revisar | `d309f31` |
| [FE-07](iniciativas/FE-07.md) | Línea en cadena y conteo, selección, borrado y deshacer | [HU-07](https://github.com/hack-cchc-2026/gravelworks/issues/7) | FE-05, FE-06 | 3 | Por revisar | `79dae14` |
| [FE-08](iniciativas/FE-08.md) | Área con huecos | [HU-08](https://github.com/hack-cchc-2026/gravelworks/issues/8) | FE-07 | 3 | Por revisar | `548d658` (#47) |
| [FE-09](iniciativas/FE-09.md) | Exportar | [HU-12](https://github.com/hack-cchc-2026/gravelworks/issues/12) | FE-06 | 1 | Por revisar | `cd3883f` |
| [FE-10](iniciativas/FE-10.md) | Chat del asistente | [HU-13](https://github.com/hack-cchc-2026/gravelworks/issues/13), [HU-14](https://github.com/hack-cchc-2026/gravelworks/issues/14) | FE-01 | 4 | Por revisar | `38c984d` |
| [FE-11](iniciativas/FE-11.md) | Edición avanzada en el lienzo | [HU-09](https://github.com/hack-cchc-2026/gravelworks/issues/9) | FE-08 | 4 | Lista | |
| [FE-12](iniciativas/FE-12.md) | Publicación en Firebase Hosting | [HU-18](https://github.com/hack-cchc-2026/gravelworks/issues/18) | FE-02 | 1 | Cortada | el backend sirve `frontend/dist` |
| [FE-13](iniciativas/FE-13.md) | Prueba de punta a punta y pulido de la demo | [HU-17](https://github.com/hack-cchc-2026/gravelworks/issues/17), [HU-18](https://github.com/hack-cchc-2026/gravelworks/issues/18) | FE-08, FE-10 | 3 | Lista | |
| [FE-14](iniciativas/FE-14.md) | Itemizado con precio unitario y costo directo | [HU-19](https://github.com/hack-cchc-2026/gravelworks/issues/19) | FE-06 | 2 | Por revisar | `fa1c4a4` |
| FE-15 | Comparar dos versiones de una lámina | [HU-20](https://github.com/hack-cchc-2026/gravelworks/issues/20) | FE-14 | 3 | En curso — gerente | `feat/fe-15-comparar` |
| FE-16 | Pendientes y consultas al mandante | [HU-25](https://github.com/hack-cchc-2026/gravelworks/issues/25) | FE-14 | 2 | Por revisar | `beb2de9` (#34) |
| FE-17 | Vista 3D de lo cubicado | [HU-26](https://github.com/hack-cchc-2026/gravelworks/issues/26) | FE-07 | 3 | Por revisar | `95d36cc` (#35), `a9fa119` (#40) |
| FE-18 | Listado de materiales | [HU-27](https://github.com/hack-cchc-2026/gravelworks/issues/27) | FE-14 | 3 | En curso — front-lider |  |
| FE-19 | Itemizado de la licitación | [HU-28](https://github.com/hack-cchc-2026/gravelworks/issues/28) | FE-14 | 4 | Por revisar | `47b9af8` (#45); enlace desde el itemizado en curso |
| FE-20 | Exportar modelo IFC | [HU-26](https://github.com/hack-cchc-2026/gravelworks/issues/26) | FE-17 | 3 | En curso — gerente | `feat/fe-20-ifc` |
| FE-21 | Exportar mediciones a DXF para AutoCAD | [HU-29](https://github.com/hack-cchc-2026/gravelworks/issues/29) | FE-07 | 2 | Por revisar | `29e2a4d` (#39), `5953253` (#41) |
| FE-22 | Área de trabajo del editor: panel plegable y asistente en columna | [HU-22](https://github.com/hack-cchc-2026/gravelworks/issues/22) | FE-10 | 2 | Por revisar | `82115aa` (#33); riel vertical en `feat/editor-max-canvas` |
| FE-23 | Ayuda por vista y buscador en la cabecera | [HU-23](https://github.com/hack-cchc-2026/gravelworks/issues/23) | FE-22 | 2 | Por revisar | `779788c` (#32) |
| FE-24 | Encabezado común del proyecto y ancho completo | [HU-22](https://github.com/hack-cchc-2026/gravelworks/issues/22) | FE-14 | 2 | Por revisar | `a8d018f` (#44) |
| FE-25 | Presupuesto: APU por partida y resumen de la oferta | [HU-28](https://github.com/hack-cchc-2026/gravelworks/issues/46) | FE-14 | 3 | Por revisar | PR #48 |
| FE-26 | Importar DWG con la API de Autodesk | HU-29 | FE-21 | 3 | En curso — gerente | `feat/dwg-import-aps` |

### Orden

1. FE-00 y FE-01, en serie: son la base de todo lo demás.
2. En paralelo: FE-03, FE-04 y FE-06.
3. En paralelo: FE-05, FE-10 (contra la simulación) y FE-09.
4. FE-07 y después FE-08.
5. FE-13. FE-11 entra solo si sobra tiempo: es lo primero que se corta.
6. Sábado en la mañana, en paralelo: FE-16, FE-17 y FE-15. Front-lider: FE-07 parte B, FE-08, FE-22 y FE-23.
7. Sábado en la tarde, solo si el recorrido base está cerrado a las 13:00: FE-18, FE-20, FE-21 y FE-19.
8. Orden de corte si falta tiempo: FE-19, FE-20, FE-18, FE-15. FE-16 y FE-17 no se cortan.

## Fechas del hackatón

- Sábado 19: control de avance al cierre de la jornada.
- Domingo 20: entrega y demo; el evento cierra a las 14:00.

La rúbrica de preselección pesa 30 % el avance construido durante el evento, 25 % la pertinencia, 25 % las decisiones técnicas y 20 % el valor de uso. El asistente (FE-10) es lo que responde las cinco preguntas del agente: quién es su dueño, cuándo actúa, hasta dónde llega solo, cómo se corrige y qué necesita para funcionar en una empresa real.

## Bloqueadas

- ninguna

## Espera a otra pista o a una persona

- Backend en este repo: hasta que llegue, el frontend se prueba contra la simulación.
- CORS del bucket de Cloud Storage para el dominio de la demo: lo necesita la subida con URL firmada.
