# GravelWorks

![Maqueta isométrica de un conjunto habitacional](docs/assets/conjunto-habitacional.jpg)

App para cubicar planos de edificación. Proyecto del equipo GravelWorks para el **Hack 2026 CChC**, track de desarrollo de proyectos.

[Ver la demo](docs/demo.md) · [Cómo se estudia una licitación](docs/licitacion.md) · [Arquitectura](docs/architecture.md) · [Configurar la API key de OpenAI](docs/openai-api-key.md)

## Qué hacemos

Quien estudia una propuesta tiene que medir muros, losas y otros elementos, ordenar las cantidades por partida y volver a revisar cuando el mandante cambia una lámina. Queremos que esa pega tome menos tiempo y que cada cantidad se pueda comprobar en el plano.

En GravelWorks cargas una lámina, fijas la escala y mides largos, áreas o unidades. El asistente puede proponer marcas; tú decides cuáles aplicar. Las cantidades quedan en el itemizado. Si hay dos revisiones, puedes comparar qué cambió. El foco es **cubicación de edificios**: no armamos ni enviamos la oferta por ti.

![Flujo de GravelWorks: lámina y escala, propuesta de medición, revisión humana e itemizado](docs/assets/flujo-cubicacion.svg)

## Las cinco preguntas del jurado

| Pregunta | En GravelWorks |
| --- | --- |
| **1. ¿Quién es su dueño?** | La persona a cargo del estudio de la propuesta en la constructora. Responde por las cantidades que usa para presupuestar. |
| **2. ¿Cuándo actúa?** | Cuando esa persona abre una lámina y le pide una medición. La propuesta usa el plano activo, su escala si está definida y las partidas del proyecto. Una nueva revisión se compara cuando el usuario la selecciona. |
| **3. ¿Qué hace solo?** | Propone partidas y marcas de medición. Para incorporar cambios, la persona revisa la propuesta y pulsa **Aplicar**. No aprueba precios, envía cotizaciones ni presenta ofertas. |
| **4. ¿Cómo se corrige?** | Puedes **Detener** una respuesta, **Cancelar** una propuesta o corregir las marcas en el visor. **Deshacer** depende de que el cambio sea reversible y esté disponible en el entorno. Para la demo, el rastro es la propuesta en el panel, las marcas en la lámina y el resultado en el itemizado. En un piloto falta validar un registro persistente de quién aprobó qué y cuándo. |
| **5. ¿Qué necesita para funcionar?** | Planos y revisiones autorizados, una escala comprobable y un itemizado. En una empresa se necesitan acceso por roles, almacenamiento privado, un servicio de procesamiento de planos y persistencia de mediciones. Las especificaciones y cotizaciones entran cuando se pasa de medir a presupuestar. |

## Correr en local

Con Node.js 22:

```sh
cd frontend
npm ci
npm run dev:mock
```

Abre [localhost:5173](http://localhost:5173) y entra a **Sede vecinal Pudahuel**. El modo mock usa datos de ejemplo: no necesita credenciales y las mediciones del mock se pierden al recargar.

Para contribuir, saca una rama desde `dev` y abre el PR contra `dev`. Desde la raíz, con las dependencias instaladas, puedes ejecutar `VITE_API_MOCK=1 bash scripts/qa.sh completo`.

[Conversión DWG → PDF](services/cad/README.md) · [Infraestructura](infra/README.md) · [Tablero](backlog/TABLERO.md)

El repo es público. No subas credenciales, planos ni presupuestos privados.
