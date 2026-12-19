# MCP de GravelWorks

Un servidor MCP (Model Context Protocol) que deja a un agente, como Claude Desktop o Claude Code, leer la cubicación de GravelWorks y crear partidas. Está pensado para usarse **a la vez** con los servidores MCP que publica Autodesk para Revit y AutoCAD: Autodesk entrega los datos del modelo o del DWG, GravelWorks entrega las partidas y las cantidades medidas en los planos, y el agente los cruza.

No replicamos lo que hacen Revit o AutoCAD. Este servidor solo envuelve la API REST de GravelWorks.

- Node 20 o superior, sin dependencias (no hay `npm install`).
- Habla JSON-RPC 2.0 por stdio, una línea por mensaje: `initialize`, `ping`, `tools/list` y `tools/call`. Soporta las revisiones de MCP que usan `initialize` (2024-11-05 a 2025-11-25). No implementa `server/discover` (revisión 2026-07-28); un cliente moderno cae a `initialize` cuando recibe ese error.
- Lo que escribe en stdout es solo protocolo; los avisos van a stderr.

## Herramientas

| Herramienta | Qué hace | Modifica datos |
| --- | --- | --- |
| `listar_proyectos` | Proyectos con su id y nombre | No |
| `listar_hojas` | Hojas de un proyecto, con su estado y si tienen escala | No |
| `leer_partidas` | Partidas con sus cantidades totales, hojas medidas y hojas sin medir | No |
| `leer_cubicacion_de_hoja` | Lo medido en una hoja: formas por partida y cada medición, o el motivo de que no se pudo medir | No |
| `exportar_csv` | El CSV de cantidades del proyecto, el mismo de la app | No |
| `crear_partida` | Crea una partida nueva con una nota «Desde Revit: ...» o «Desde AutoCAD: ...» | **Sí** |

`crear_partida` lo dice al comienzo de su descripción («MODIFICA DATOS») y va marcada como no de solo lectura en `annotations`, para que el cliente pida confirmación. Si el proyecto ya tiene una partida con ese nombre, no crea otra: devuelve la existente sin cambiarla.

### Por qué no hay «agregar cantidad desde CAD»

El backend de GravelWorks no guarda cantidades puestas a mano: calcula cada medición a partir de las formas dibujadas sobre una hoja con escala, y las únicas rutas que escriben formas son las del editor. Para guardar una cantidad de Revit o AutoCAD habría que cambiar el backend, y este cambio no lo toca. Por eso:

- `crear_partida` acepta `cantidad_referencia` y `unidad_referencia`, y las deja **escritas en la nota** («Referencia del Revit: 45,3 m2 (no es una medición del plano)»). No suman a ningún total.
- La medición real se sigue haciendo en el plano, dentro de GravelWorks.

### Unidades

Cada cantidad trae su unidad (`LM`, `SM`, `M3`, `EA`...). Revit y AutoCAD informan en las unidades del modelo (a menudo metros o milímetros): el agente debe leer la unidad antes de comparar.

## Configuración

Variables de entorno del servidor:

| Variable | Por defecto | Qué es |
| --- | --- | --- |
| `GW_API_URL` | `http://127.0.0.1:8000/api` | Dirección de la API de GravelWorks |
| `GW_TIMEOUT_MS` | `15000` | Tiempo máximo de cada llamada al backend |

Cambia `RUTA` por la carpeta donde clonaste el repo de GravelWorks. En Windows, dentro de JSON usa `/` o `\\`.

### Claude Desktop

Abre Settings > Developer > Edit Config y edita `claude_desktop_config.json`. Reinicia Claude Desktop al guardar.

```json
{
  "mcpServers": {
    "gravelworks": {
      "command": "node",
      "args": ["RUTA/integrations/mcp/bin/gravelworks-mcp.mjs"],
      "env": { "GW_API_URL": "http://127.0.0.1:8000/api" }
    },
    "Revit MCP Read-Tools Technical Preview": {
      "command": "C:\\Program Files\\Autodesk\\Revit 2027 MCP Server Read-Tools Technical Preview\\Autodesk.RevitMcpServer.Stdio.exe",
      "args": ["--ManageConfigurationWithAutodeskRevitPluginInstaller=true"]
    }
  }
}
```

La entrada de Revit es la que publica Autodesk para Claude Desktop (requiere Revit 2027.2 o posterior y el complemento instalado; es una vista previa técnica). Autodesk ofrece también los modos Write-Tools y Experimental-Tools, que pueden modificar el modelo: copia su configuración desde la página oficial, [Setting Up Revit Public MCP Server](https://help.autodesk.com/cloudhelp/ENU/ADSKMCP-RevitMcp/files/ADSKMCP_RevitMcp_setting_up_revit_mcp_server_html.html). Una barra invertida simple en la ruta o una coma al final impide que Claude Desktop cargue el archivo.

### Claude Code (`.mcp.json`)

Archivo `.mcp.json` en la raíz del proyecto donde trabajas con el agente. Tiene el mismo formato `mcpServers` (servidores locales con `command` y `args`):

```json
{
  "mcpServers": {
    "gravelworks": {
      "command": "node",
      "args": ["RUTA/integrations/mcp/bin/gravelworks-mcp.mjs"],
      "env": { "GW_API_URL": "http://127.0.0.1:8000/api" }
    },
    "revit": {
      "command": "C:\\Program Files\\Autodesk\\Revit 2027 MCP Server Read-Tools Technical Preview\\Autodesk.RevitMcpServer.Stdio.exe",
      "args": ["--ManageConfigurationWithAutodeskRevitPluginInstaller=true"]
    }
  }
}
```

Con `claude mcp list` ves si cada servidor conectó. Autodesk documenta la configuración del cliente solo para Claude Desktop y Cursor; la de Claude Code usa el mismo comando y los mismos argumentos, pero no la probamos.

### AutoCAD y Civil 3D

Autodesk publica servidores MCP en vista previa para AutoCAD y Civil 3D, pero no pudimos leer una guía oficial de configuración para Claude (la página de soporte de Autodesk respondió 403 y la documentación de AutoCAD que encontramos nombra solo a Autodesk Assistant como cliente). Por eso **no incluimos una entrada de AutoCAD**: no inventamos comandos. Sigue la documentación de Autodesk de tu versión y agrega la entrada que ella indique dentro de `mcpServers`, junto a `gravelworks`. Los flujos 2 y 3 de abajo asumen que ese servidor ya conecta.

## Flujos de ejemplo

Los prompts van tal cual; el agente elige las herramientas.

**1. De Revit a partidas de GravelWorks**

> Lee los muros del modelo de Revit abierto y créalos como partidas en el proyecto Quinta Monroy de GravelWorks. Una partida por tipo de muro, con su área como referencia, y no repitas las que ya existan.

El agente usa las herramientas de lectura de Revit para agrupar los muros por tipo, `listar_proyectos` para encontrar Quinta Monroy, `leer_partidas` para ver cuáles existen y `crear_partida` (con `origen: "Revit"`) por cada tipo que falte. Las áreas quedan en la nota como referencia.

**2. Comparar un DWG con las partidas**

> Compara las capas de este DWG con las partidas de GravelWorks del proyecto Quinta Monroy. Dime qué capas no tienen partida y qué partidas no vienen de ninguna capa. No crees nada.

Solo lectura: `leer_partidas` más lo que lea el servidor de AutoCAD. Como las notas de las partidas guardan «Desde AutoCAD: <capa>», el agente puede cruzarlas por nombre de capa.

**3. Contrastar el modelo con lo medido en el plano**

> Toma la cubicación de la hoja «ARQ-01 Planta primer nivel» de Quinta Monroy en GravelWorks y compárala con el área de muros y el conteo de puertas del modelo de Revit abierto. Señala las diferencias mayores a 5 % y las partidas que no se pudieron medir.

Usa `listar_hojas`, `leer_cubicacion_de_hoja` (valores y motivos de lo que no se midió) y las herramientas de lectura de Revit. No escribe nada.

## Qué se probó y qué no

Probado:

- `node --test` en `integrations/mcp/`: 22 pruebas que lanzan el servidor por stdio contra un backend falso (`http.createServer` en un puerto libre). Cubren `initialize` (y la versión que ofrece cuando el cliente pide una desconocida), `ping`, `tools/list`, cada herramienta, el contenido exacto de lo que se envía al backend en `crear_partida`, el rechazo de duplicados, errores del backend (404, respuesta que no es JSON, sin conexión, tiempo agotado), argumentos inválidos, métodos desconocidos y JSON roto.
- Contra el backend real (`127.0.0.1:8000`), **solo las herramientas de lectura**: `initialize`, `tools/list`, `listar_proyectos`, `listar_hojas`, `leer_partidas`, `leer_cubicacion_de_hoja` y `exportar_csv` respondieron con los datos del proyecto Quinta Monroy. `crear_partida` no se corrió contra el backend real.

No probado:

- No hay Revit ni AutoCAD en la máquina de desarrollo: nunca se conectó este servidor junto a los de Autodesk ni se corrieron los tres flujos con un agente real. Los flujos están escritos según lo que hace cada herramienta.
- No se probó dentro de Claude Desktop ni de Claude Code; los pasos de configuración salen de la documentación de Autodesk y de la de cada cliente.
- El servidor no tiene autenticación: usa la API tal como está expuesta en `GW_API_URL`. Apúntalo solo a un backend local o de desarrollo.
- Las rutas que usa vienen del backend de cubicación (`/api/projects`, `/api/pages/{id}/takeoff`, `export.csv`, `conditions`). El backend de demostración que hoy está en `backend/` de este repo es solo un esqueleto sin esas rutas.
