# GravelWorks

![Maqueta isométrica de un conjunto habitacional](docs/assets/conjunto-habitacional.jpg)

Del ZIP de una licitación a un itemizado cubicado y valorizado. Proyecto del equipo GravelWorks para el **Hack 2026 CChC**, track de desarrollo de proyectos.

[Ver la demo](docs/demo.md) · [Cómo se estudia una licitación](docs/licitacion.md) · [Arquitectura](docs/architecture.md) · [Correr en local](docs/correr-local.md) · [Configurar la API key de OpenAI](docs/openai-api-key.md)

## Qué hacemos

Quien estudia una propuesta recibe un paquete de antecedentes (planos, itemizado del mandante, especificaciones y memorias) y tiene pocos días para cubicar cada partida, ponerle precio y armar la oferta. Queremos que esa pega tome horas en vez de días, y que cada cantidad diga de dónde sale.

En GravelWorks subes el **ZIP de la licitación**. La app ordena los antecedentes y un agente cubica el itemizado completo con las reglas y los supuestos del método. Cada partida queda **calculada**, **estimada** o **pendiente**, con su fórmula, su evidencia y lo que falta. Una persona revisa, corrige, aprueba e incluye o excluye cada partida. Con los precios unitarios cargados en CSV, el itemizado se valoriza y la propuesta suma gastos generales, utilidad e IVA, y se descarga en Excel.

```mermaid
flowchart LR
  A[ZIP de la licitación] --> B[Antecedentes ordenados]
  B --> C[Cubicación del agente<br/>calculada · estimada · pendiente]
  C --> D[Revisión humana<br/>corregir · aprobar · incluir]
  D --> E[Itemizado valorizado<br/>precios unitarios CSV]
  E --> F[Propuesta<br/>GG · utilidad · IVA · Excel]
  G[Supuestos del método] -.-> C
  G -.-> H[Plazo de obra y partidas en meses]
  H -.-> E
```

## Qué hay en la app

- **Medir · Cubicación.** Pides una cubicación y el agente revisa en conjunto los documentos listos del proyecto. Cada revisión queda versionada; puedes corregir una partida y enviar las correcciones como una revisión nueva, o preguntarle al copiloto qué falta.
- **Presupuestar · Itemizado y Propuesta.** El itemizado del mandante con las cantidades del estudio, el estado de cada partida y la evidencia. La propuesta muestra la decisión, el PU y el subtotal de cada partida, y lo que falta para cerrar el monto.
- **Presupuestar · Precios unitarios.** Cargas un CSV con los PU del proyecto; se guardan y se asignan a las partidas aunque la cubicación termine después.
- **Presupuestar · Supuestos.** Los valores del método, editables por proyecto: excavación diaria, hormigonado mensual por torre, plazo de terminaciones, uso de equipos, distancia entre pilas, sobreexcavación y otros. Un panel muestra, antes de guardar, cómo cambian el **plazo de obra** por fase, las partidas que se pagan por mes (grúa, arriendos, aseo) y el costo directo. Lo que cambia cantidades se aplica en la próxima cubicación.
- **Licitar.** Pendientes y consultas, versiones de los antecedentes, entregables y revisión contra la norma.

## Las cinco preguntas del jurado

| Pregunta | En GravelWorks |
| --- | --- |
| **1. ¿Quién es su dueño?** | La persona a cargo del estudio de la propuesta en la constructora. Responde por las cantidades y los precios con que se presenta la oferta. |
| **2. ¿Cuándo actúa?** | Cuando esa persona sube el ZIP de la licitación y pide una cubicación. El agente usa los documentos que quedaron listos, el itemizado del mandante y los supuestos guardados del proyecto. Una corrección o un antecedente nuevo se cubican en una revisión nueva, cuando la persona la pide. |
| **3. ¿Qué hace solo?** | Lee los antecedentes, cubica cada partida, explica la fórmula y los supuestos, marca lo que no pudo medir y publica las cantidades al estudio. Asigna los PU cargados por la persona. No aprueba cantidades, no fija precios ni utilidad y no presenta la oferta. |
| **4. ¿Cómo se corrige?** | Cada partida se puede **Corregir** (abre una versión nueva) o **Decidir**: aprobar, devolver, pedir información, incluir o excluir, siempre con revisor y motivo. Una partida excluida conserva su PU y su motivo, pero no suma. Cada versión de la partida guarda quién decidió, qué y por qué; las revisiones de la cubicación y las ofertas también quedan versionadas. |
| **5. ¿Qué necesita para funcionar?** | El paquete de la licitación (planos en DXF o PDF y el itemizado en Excel), los precios unitarios del proyecto y una API key del modelo de lenguaje en el servidor. En una empresa: acceso por roles, almacenamiento privado y la validación de los supuestos del método con su propia historia de obras. |

## Correr en local

Solo el frontend, con datos de ejemplo y sin credenciales (Node.js 22):

```sh
cd frontend
npm ci
npm run dev:mock
```

Abre [localhost:5173](http://localhost:5173) y entra a **Sede vecinal Pudahuel**. Las mediciones del mock se pierden al recargar. Para el flujo completo con backend (subir el ZIP y cubicar), sigue [Correr en local](docs/correr-local.md).

Para contribuir, saca una rama desde `dev` y abre el PR contra `dev`. Desde la raíz, con las dependencias instaladas, puedes ejecutar `VITE_API_MOCK=1 bash scripts/qa.sh completo`.

[Conversión DWG → PDF](services/cad/README.md) · [Infraestructura](infra/README.md) · [Tablero](backlog/TABLERO.md)

El repo es público. No subas credenciales, planos ni presupuestos privados.
