# Estilos de GravelWorks

Guía corta para quien construye una pantalla o una pieza del editor. La regla de fondo: **no se inventan estilos**. Si una clase compartida sirve, se usa; si falta algo, se pide aquí y se agrega aquí.

## Cómo está armado

| Archivo | Qué contiene |
| --- | --- |
| `tokens.css` | Todos los valores: colores, tipografía, espacios, radios, sombras, movimiento, capas (`z-index`) y medidas del editor. Medidas de pantallas: `--size-project-bar` (la fila del encabezado del proyecto), `--size-title-skeleton` (título que carga), `--width-table-min`, `--width-col-*` (columnas del itemizado) y `--width-price-input` (el precio de una fila), `--ring-bottom` (línea fina bajo una fila). |
| `base.css` | Reinicio, tipografía de `h1`/`h2`/`p`, foco, selección, barras de scroll y utilidades (`gw-muted`, `gw-num`, `gw-wrap`, `gw-sr-only`). |
| `components.css` | Las clases compartidas de abajo. |
| `editor.css` | El marco del editor y dónde va cada pieza flotante. |
| `../app/shell.css` | Barra superior y `gw-page` (el ancho útil completo de cada pantalla, con el margen lateral `--header-gutter`, 24 px, igual al de la barra). La barra es la misma en todas las vistas: `--header-height` (56 px); no se cambia por pantalla. Siempre una sola fila, a cualquier ancho: bajo 720 px la marca queda solo con su ícono, el selector de proyecto llega hasta 40vw, «Preguntar» queda solo con su ícono y el buscador se pliega en un botón redondo «Buscar» que lo despliega sobre toda la barra (Esc lo cierra y el foco vuelve al botón). «Preguntar» aparece solo en las vistas que lo ofrecen, a la izquierda del buscador; en las demás no queda hueco y el buscador va a la derecha, junto a la ayuda. Junto a la marca va el selector de proyecto (`ProjectSwitcher.tsx` y `projectSwitcher.css`, `gw-switcher*`): el nombre del proyecto abierto («Proyectos» fuera de uno, hasta `--width-switcher` y después con puntos suspensivos) y, al abrirlo, un buscador, la lista (hasta `--height-switcher-list`) y «Ver todos los proyectos»; con datos de ejemplo, los proyectos de muestra llevan la insignia «Ejemplo» ahí y no en la barra. |
| `../ui/PageHeader.tsx`, `../ui/page-header.css` | El encabezado de toda vista (`PageHeader`): título (con el botón de volver si lo hay), un resumen de una línea que se envuelve y nunca se corta, las acciones a la derecha y una segunda fila para la navegación y los filtros. Bajo 720 px, dos o más acciones pasan a una fila propia. Lo usan el proyecto, Proyectos, Equipo de la empresa y Tablero; una vista nueva no arma encabezado propio. |
| `../project/project.css` | El encabezado del proyecto (`ProjectLayout`), igual en todas las pestañas, en dos filas. Arriba: volver, el nombre completo (pasa a una segunda línea antes que cortarse; solo un nombre más largo que eso termina en puntos suspensivos), la nota de la pestaña en una línea y, a la derecha, sus acciones; esa fila mide al menos `--size-project-bar`, con la que se alinea el editor. Abajo, la navegación: un solo control segmentado con Resumen y las tres etapas (Medir, Presupuestar, Licitar), y a su lado las pestañas de la etapa. Bajo 720 px (`COMPACT_BAR_QUERY`): arriba volver, el nombre y un solo «⋮» con todas las acciones de la pestaña; abajo el control segmentado, siempre a la vista, y debajo las pestañas en una línea propia que se desplaza de lado, sin barra visible, con la pestaña actual a la vista; la nota, si hay, va al final en una línea. Ahí el margen lateral de la barra y de las páginas baja a 16 px (`--header-gutter`; el editor sigue en 24). Las etapas y sus pestañas salen de `../project/stages.ts`. Cada pestaña pone lo suyo con `<ProjectActions>` y `<ProjectNote>`; no arma encabezado propio. `<ProjectActions compactItems={…}>` da las mismas acciones como opciones del «⋮» del teléfono; el selector $/UF no va ahí: en el teléfono queda a la vista arriba de la pantalla (`CurrencyToggle` con `inBody`). |
| `../search/search.css`, `../help/help.css` | Lo propio del buscador (`gw-search*`) y de la ayuda (`gw-help*`) de la barra superior. Viven en su carpeta y no son clases compartidas. |

Todo se carga solo desde `main.tsx` (`base.css` importa el resto). Una pantalla no importa CSS de estilos compartidos; si necesita CSS propio, lo pone junto a su componente y **solo con variables de `tokens.css`**.

## Criterio visual

Claro y nítido, inspirado en la interfaz de Attio (se toma el lenguaje, no su marca ni su código).

- Fondo casi blanco (`--color-bg`) y bloques blancos con un borde de 1 px muy suave (`--ring-card`), sin sombra. Solo lo que flota (menús, diálogos, piezas del editor) lleva sombra.
- Radios chicos: 6 px en botones y campos, 10 px en bloques. Píldoras solo en etiquetas, avatares y piezas flotantes del editor.
- Inter. Títulos de página en 20 px semibold con tracking apretado; títulos de bloque en 16 px semibold; cuerpo en 14 px.
- Acción principal: botón negro. Una sola por zona. Los demás botones son blancos con borde, o de texto en gris.
- El azul (`--color-accent`) marca solo el foco y lo seleccionado. La pestaña activa lleva una línea negra de 2 px.
- Amarillo solo para avisos. El ámbar de la marca (`--gw-brand`) vive solo en el logo.
- Etiquetas de datos (encabezados de tabla, `dt` de una ficha) en mono, `--text-xs`, en `--color-text-muted`. Las cifras siempre con `gw-num` (o dentro de `gw-chip`).
- Sin modo oscuro. Iconos solo de `lucide-react`, a 16 px dentro de botones y filas, 20 px en barras de herramientas.
- Barras de scroll finas (`--scrollbar-size`, 8 px) y sin flechas, que solo se ven con el mouse encima de lo que hace scroll (o con el foco adentro) y guardan su espacio; las define `base.css` y ningún componente les pone estilo propio (`gw-tabs`, `gw-toolbar` y, en el teléfono, la tira de Resumen, etapas y pestañas del encabezado del proyecto las ocultan del todo).

## Densidad: solo lo necesario

Regla de la Dirección. Cada vista muestra solo lo que hace falta para trabajar; el área de trabajo manda.

- **Las explicaciones van en la ayuda (?) de la barra superior**, no en la vista: artículos de ley, qué hace un campo, cómo se usa una pestaña. En la vista cabe a lo más una pista de una línea, y solo si sin ella no se puede actuar.
- **Un campo suelto va en la línea de su título**: la etiqueta a la izquierda y el control a la derecha, sin pista debajo.
- **Los filtros van en la fila de las pestañas**, a la derecha, compactos: etiqueta en línea y control de 32 px (`gw-filter`). Nunca en una fila propia con la etiqueta arriba.
- **Espacios cortos y de una sola escala**: tarjetas con 16 px de relleno (`gw-card--pad`), 16 px entre bloques de la página (`gw-page`), chips chicos (`gw-badge`). La barra superior usa un solo espacio entre sus elementos y una sola altura de control.
- **Totales y filas de grupo sin banda de color**: una línea arriba y el texto en semibold. `--color-surface-sunken` no pinta filas de tabla.
- **Una cifra «X de Y» es una barra de avance** (`gw-meter`) con los dos montos, no dos líneas de texto.
- **Una tabla más ancha que la pantalla hace scroll en su propia caja**; la página nunca hace scroll lateral.
- **En una tabla, una cifra o un precio nunca se parte en dos líneas** (`gw-num`, `white-space: nowrap`), y el relleno lateral de la tabla es el mismo de la tarjeta, no el doble.
- **El encabezado de una tabla queda fijo** (`position: sticky`) al hacer scroll, para saber siempre qué es cada columna. Para eso la tabla no va dentro de una caja con `overflow` propio salvo que esa caja tenga alto y haga el scroll vertical.
- **Un texto que se repite fila tras fila es un chip** (`gw-badge`, una o dos palabras: «Crédito», «Contado»), no una frase en cada fila.

## Qué clase usar para cada cosa

### Botones

```html
<button class="gw-btn gw-btn--primary"><Plus /> Nuevo proyecto</button>  <!-- la acción principal -->
<button class="gw-btn">Cancelar</button>                                  <!-- secundario -->
<button class="gw-btn gw-btn--text">Ver detalle</button>                  <!-- texto (alias: gw-btn--ghost) -->
<button class="gw-btn gw-btn--danger">Eliminar</button>                   <!-- peligro suave -->
<button class="gw-btn gw-btn--danger-solid">Sí, eliminar</button>         <!-- peligro confirmado, solo en diálogos -->
<button class="gw-btn gw-btn--sm">Chico</button>                          <!-- 32 px; también gw-btn--block -->
<button class="gw-icon-btn" aria-label="Cerrar"><X /></button>            <!-- solo icono; siempre con aria-label -->
<button class="gw-icon-btn gw-icon-btn--sm gw-icon-btn--primary" aria-label="Enviar"><ArrowUp /></button>  <!-- acción principal redonda, solo icono -->
<button class="gw-btn" aria-busy="true"><span class="gw-spinner"></span> Guardando</button>
```

Vecinos distintos: en una fila, texto, secundario y principal, en ese orden de menos a más énfasis. `gw-icon-btn[aria-pressed="true"]` se ve activo (azul suave): solo para una herramienta o una opción encendida, no para un menú o un popover abierto. Un `<a>` o `<Link>` también puede llevar `gw-btn`.

**Volver atrás:** siempre con `<BackNav>` (`src/app/BackNav.tsx`): un botón redondo chico y blanco, solo con el ícono (`gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled`, con aria-label «Volver a …»), en la misma línea que el título de la pantalla. Nunca un enlace de texto con chevron como «‹ Proyecto» ni el botón solo en una fila. Vuelve a la pantalla desde la que llegaste (el itemizado que abrió una hoja), saltándose las pestañas del mismo proyecto; si entraste por un enlace, una recarga o una pestaña nueva, va a su destino fijo (`back.to`).

### Campos

```html
<div class="gw-field">
  <label class="gw-label" for="n">Nombre</label>
  <input id="n" class="gw-input" aria-invalid="true" aria-describedby="n-err" />
  <p id="n-err" class="gw-field-error">Falta el nombre.</p>
  <!-- ayuda: <p class="gw-hint">…</p> -->
</div>
<select class="gw-select">…</select>
<textarea class="gw-textarea"></textarea>
<div class="gw-input-icon"><Search /><input class="gw-input" /></div>       <!-- con icono al inicio -->
<div class="gw-input-icon gw-input-icon--end">                                <!-- y algo corto al final, como un atajo -->
  <Search /><input class="gw-input" /><span class="gw-kbd gw-input-icon__end">/</span>
</div>
```

El estado de error sale de `aria-invalid="true"`. Para cifras, agrega `gw-input--num`; para campos densos de un panel, `gw-input--sm`.

### Tarjetas, listas y estados

```html
<div class="gw-card gw-card--pad">…</div>                 <!-- tarjeta con aire; sin --pad queda sin relleno (para listas) -->
<div class="gw-card">
  <div class="gw-card__head"><h2>Título</h2></div>
  <div class="gw-card__body">…</div>
  <div class="gw-card__foot"><button class="gw-btn">…</button></div>
</div>

<ul class="gw-card gw-list" aria-label="Hojas">
  <li>
    <a class="gw-list__row gw-list__row--link" href="…">
      <span class="gw-list__title">A-101 Planta general</span>
      <span class="gw-badge">Con escala</span>
      <ChevronRight />                                     <!-- el último svg se mueve al pasar el mouse -->
    </a>
  </li>
</ul>
<!-- fila elegida: class="gw-list__row is-selected" (o aria-current="true"); lista densa: gw-list gw-list--dense -->

<div class="gw-card gw-empty">                             <!-- estado vacío: icono, título, una línea, un botón -->
  <FolderOpen />
  <div><h2>Todavía no hay proyectos</h2><p class="gw-muted">Crea el primero…</p></div>
  <button class="gw-btn gw-btn--primary">Nuevo proyecto</button>
</div>

<span class="gw-skeleton gw-skeleton--text" style="width: 40%"></span>      <!-- carga; del alto y forma del contenido final -->
<span class="gw-skeleton gw-skeleton--title" style="width: 260px"></span> <!-- el título de una pantalla que carga: alto `--size-title-skeleton`, solo el ancho va en línea -->
<div class="gw-alert" role="alert"><span>No pudimos cargar.</span><button class="gw-btn gw-btn--sm">Reintentar</button></div>
```

`gw-alert--info` y `gw-alert--warning` para los otros tonos.

### Chips, insignias y atajos

```html
<span class="gw-chip"><span class="gw-chip__value">186</span><span class="gw-chip__unit">m</span></span>   <!-- cantidad -->
<span class="gw-chip gw-chip--ink">…</span>      <!-- la partida elegida -->
<button class="gw-chip">…</button>               <!-- clicable -->

<span class="gw-swatch" style="--swatch: #e11d48"></span>   <!-- color de la partida; único estilo en línea permitido, porque es un dato -->

<span class="gw-badge">Sin escala</span>
<span class="gw-badge gw-badge--success gw-badge--dot">Lista</span>   <!-- success, warning, danger, info, outline -->
<span class="gw-kbd">V</span>
```

El número va siempre con su unidad en `gw-chip__unit` y en métrico primero (m, m², m³); sin escala se escribe `—`, nunca 0.

### Barra de avance

```html
<div class="gw-meter" role="progressbar" aria-label="Hojas con medición" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" style="--share: 50%"></div>
```

Una barra fina para una parte de un total (`--share`, de 0 a 100 %, es un dato como `--swatch`). Siempre con `role="progressbar"` y el número escrito al lado («3 de 8»); sin total no hay barra, nunca una al 0 %. El ancho de la mini barra de tres tramos de la lista de proyectos es `--width-mini-meter`.

Proyectado contra presupuestado, en dos colores: `gw-meter gw-meter--delta` con `--share` (la parte común, en tinta) y `--delta` (la diferencia), y `is-over` cuando el proyectado se pasa (rojo) o `is-under` cuando queda bajo (verde, lo que sobra del presupuesto). Con una de esas dos clases la diferencia nunca baja de un punto visible, por chica que sea. La barra mide el mayor de los dos montos, y al lado van los dos montos escritos.

```html
<div class="gw-meter gw-meter--delta is-over" role="img" aria-label="Proyectado $2.635 millones de $2.633 millones presupuestados: 0,1 % sobre" style="--share: 99.9%; --delta: 0.1%"></div>
```

### Pestañas y selector segmentado

```html
<div class="gw-tabs" role="tablist"><button role="tab" aria-selected="true">Planos</button><button role="tab">Cantidades</button></div>
<div class="gw-segmented"><button aria-pressed="true">Metros</button><button aria-pressed="false">Pies</button></div>
```

`gw-tabs` cambia de vista (la elegida lleva la línea negra de 2 px) y se pone sobre el fondo de la página, no dentro de una tarjeta. `gw-segmented` elige una opción entre pocas (la elegida va en blanco).

### Barra de herramientas, panel, menú, diálogo y aviso

```html
<div class="gw-toolbar" role="toolbar" aria-label="Herramientas">
  <button class="gw-toolbar__btn" aria-pressed="true" aria-label="Seleccionar"><MousePointer2 /></button>
  <span class="gw-toolbar__sep"></span>
  <button class="gw-toolbar__btn"><Ruler /><span class="gw-toolbar__label">Medir</span></button>
  <button class="gw-chip"><span class="gw-chip__value">1:100</span></button>   <!-- la escala: chip neutro -->
</div>

<section class="gw-panel">
  <header class="gw-panel__head"><h2 class="gw-panel__title">Asistente</h2><button class="gw-icon-btn" aria-label="Cerrar"><X /></button></header>
  <div class="gw-panel__body">…</div>              <!-- hace scroll solo -->
  <footer class="gw-panel__foot">…</footer>
</section>
<!-- encabezado de grupo dentro de un panel: <div class="gw-group-title">Muros interiores <button class="gw-icon-btn gw-icon-btn--sm gw-group-title__action">…</button></div> -->

<div class="gw-menu-anchor">
  <button class="gw-btn">Exportar</button>
  <div class="gw-menu gw-menu--end" role="menu">      <!-- gw-menu--up para abrir hacia arriba -->
    <button class="gw-menu__item" role="menuitem"><Download /> Excel</button>
    <div class="gw-menu__sep"></div>
    <button class="gw-menu__item gw-menu__item--danger" role="menuitem"><Trash2 /> Eliminar</button>
  </div>
</div>

<dialog class="gw-dialog">                           <!-- showModal(); sin <dialog>: .gw-dialog-backdrop alrededor de <div class="gw-dialog"> -->
  <div class="gw-dialog__head"><h2>Eliminar proyecto</h2></div>
  <div class="gw-dialog__body">Se borran sus planos y partidas.</div>
  <div class="gw-dialog__foot"><button class="gw-btn gw-btn--text">Cancelar</button><button class="gw-btn gw-btn--danger-solid">Eliminar</button></div>
</dialog>

<div class="gw-toast-region"><div class="gw-toast"><Check /> Escala aplicada</div></div>   <!-- una línea; con acción: <button class="gw-toast__action"> -->
```

**Acciones de un encabezado o de una fila:** la acción principal queda visible y las demás van en un menú «⋮» (`<OverflowMenu>` de `src/ui/`, con aria-label «Más acciones» o «Más acciones de …»); si hay una sola acción, se deja visible y sin «⋮». Las opciones que borran llevan `danger` y siguen pidiendo confirmación. El menú se ubica en la ventana (`position: fixed`, con `top`/`left` en línea calculados por el componente, porque son un dato).

Un menú que lleva texto en vez de opciones (un popover, como la ayuda de la barra superior) suma `gw-menu--wide` (ancho `--width-popover`) y una cabecera: `<div class="gw-menu__head"><h2 class="gw-menu__title">…</h2><button class="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar"><X /></button></div>`. No lleva `role="menu"`.

Un diálogo solo para lo que exige detener al usuario (confirmar algo irreversible). Lo demás va inline, en un panel o en un aviso.

## Reglas del editor

El marco (`gw-editor`) es de la pantalla del editor; las funciones solo montan piezas dentro de él.

```
┌ barra superior (shell, 56 px; ahí va «Preguntar») ─────────────────────────┐
│ panel izquierdo  │ [‹ A-101 · 1:100 ˅]                     │ asistente     │
│ .gw-editor__side │   lienzo  .gw-editor__canvas            │ (si está      │
│                  │   (el plano + piezas flotantes)         │  abierto)     │
│                  │                                         │               │
└──────────────────┴─────────────────────────────────────────┴───────────────┘
```

- **A sangre**: las columnas van de la barra superior a los bordes de la ventana, sin margen, radio ni marco; una línea fina (`--hairline`, `--color-border`) separa el lienzo del panel y del asistente. La hoja va plana sobre el lienzo, sin sombra. Detrás del plano (el lienzo del editor y la comparación de Versiones) va `--color-plan-backdrop`, un pastel del ámbar del logo, para que la hoja se separe del fondo general; es el único ámbar que no marca una herramienta o una selección.
- **Ficha de la hoja** (`gw-editor__bar` con `gw-sheet-chip`): una píldora de 40 px arriba a la izquierda del lienzo, siempre, con volver y «A-101 · 1:100» («A-101 · sin escala» sin escala). Al hacer clic abre los datos de la hoja: el nombre completo y, en dos columnas (la etiqueta a la izquierda en color secundario, el valor alineado a la derecha), la revisión (si el nombre la trae entre paréntesis), la escala y el estado; debajo, a todo el ancho, «Cambiar escala» («Fijar escala» sin escala), que abre la escala del riel. Esc o un clic afuera la cierran y el foco vuelve a la ficha.
- El panel izquierdo se oculta y se muestra con la pestaña del borde (`gw-editor__edge-tab`: 32 × 28 px: un tramo recto de 12 px pegado al borde izquierdo del lienzo y un medio círculo de radio 16, justo debajo de la ficha de la hoja (a `--editor-float-offset` del borde de arriba), con un chevrón) o con la tecla `[`. Oculto (`gw-editor--side-hidden`), el lienzo toma su ancho.
- Pantalla completa (último botón del riel del plano o la tecla `F`) pone toda la página a pantalla completa: solo se van las barras del navegador; la barra superior («Preguntar», búsqueda y ayuda), el panel, el asistente y los avisos siguen. No lleva CSS propio. Esc sale (lo maneja el navegador), y salir del editor la deja si la puso el editor.
- El asistente es una columna del marco (`gw-editor--assistant-open`, `.gw-editor__assistant`, ancho `--editor-assistant-width`), de alto completo, que empuja al lienzo. Lo abre «Preguntar» en la barra superior.

- **Panel izquierdo** (partidas y hojas): dentro de `gw-editor__side`, con `gw-group-title` y `gw-list` (ahí ya se vuelve densa). Una fila por partida: `gw-swatch`, `gw-list__title`, `gw-chip` con la cantidad. La partida activa lleva `is-selected`, y su chip, `gw-chip--ink`.
- **Piezas flotantes**: dentro de `.gw-editor__canvas`, con la clase `gw-float` más **una** posición, y sin contenedores intermedios con `position` (el tamaño y la posición salen de las clases). Nunca `position: absolute` propio ni márgenes a ojo. Las esquinas calzan con la cabecera de las otras vistas del proyecto, para que nada se mueva al entrar al editor: el borde izquierdo de la ficha de la hoja y el derecho de Exportar y del riel van a `--editor-inset-x` (= `--header-gutter`, 24 px) del borde del lienzo, y la fila de arriba (ficha, Exportar) a `--editor-inset-top`, centrada en la fila de la cabecera del proyecto (`--space-3` bajo la barra superior, `--size-project-bar` de alto). El margen de abajo y el espacio entre piezas es `--editor-gap` (16 px). Con el panel izquierdo a la vista o el asistente abierto, el lienzo empieza o termina en ellos, así que la ficha y Exportar quedan a esa distancia de su borde, no del de la ventana.

  | Pieza | Clases |
  | --- | --- |
  | Riel del plano, de arriba abajo: herramientas (Seleccionar, Medir), deshacer y rehacer, el chip de escala, zoom (+, porcentaje, −, Ajustar) y pantalla completa | `gw-viewer__rail` (borde derecho, centrado en alto) con dos `gw-viewer__pill` unidas; un solo botón, `gw-viewer__tool`, y un solo separador, `gw-viewer__sep` |
  | Mostrar u ocultar partidas | `gw-editor__edge-tab` (borde izquierdo, bajo la píldora del título) |
  | Propiedades de la partida (320 px) | `gw-float gw-float--right gw-float--properties` + `gw-panel` |
  | Aviso dentro del lienzo | `gw-float gw-float--bottom` |
  | Exportar (redondo, solo icono) | `gw-float gw-float--top-right` |

  Todas las piezas flotantes del lienzo tienen la misma altura, `--editor-pill-height` (40 px): la píldora del título, Exportar, la pestaña del panel, la tira de calibrar, los avisos del editor y el ancho del riel. Por dentro, botones de 32 px (`--control-height-sm`) con 4 px de relleno parejo, así que sus bordes de arriba y de abajo coinciden. La barra superior de la app no cuenta: es de 56 px. El riel tiene ese mismo ancho, va debajo de Exportar, en su mismo eje y a 16 px (relleno de 4 px y 4 px entre botones y a cada lado de un separador; la escala y el porcentaje en una línea, a `--text-3xs`) y se corre solo a la izquierda de un panel acoplado a la derecha. El popover de la escala se abre a su izquierda y nunca sale del lienzo: si no cabe, se corre a la derecha sobre el riel y ese panel. Con poca altura de ventana el riel suelta, en orden, el porcentaje (sigue en el grupo para lectores de pantalla), los separadores y, al final, el zoom pasa a una píldora propia abajo a la derecha; más bajo aún, cada píldora se achica y se desplaza con una barra fina. Los avisos pasajeros («Elige una partida para medir») van arriba al centro, a `--editor-float-offset` del borde del lienzo.
- **Ajustar** y la primera vista encuadran el contenido de la hoja con 8 % de margen (`src/editor/contentBox.ts`): lo medido; sin mediciones, lo dibujado (los píxeles que no son casi blancos, en una copia de 256 px de la imagen, una vez por imagen); si no se puede leer, la hoja completa. «Ver hoja completa», en el mismo grupo del zoom, vuelve a la hoja entera (100%). El espacio libre (`fitPlan` en `src/editor/fit.ts`) es el lienzo menos lo que flota en sus bordes: a la derecha el riel (24 + 40 + 8), a la izquierda la pestaña del panel (28 + 8) y 16 arriba y abajo. Si el lienzo cambia de ancho (panel, asistente), una vista encuadrada se encuadra de nuevo y una vista con zoom propio conserva el centro y el tamaño en pantalla.
- **Moverse por el plano**: la rueda solo acerca y aleja donde está el mouse; para mover se arrastra un lugar vacío con Seleccionar, con la barra espaciadora o con el botón del medio. El arrastre funciona también con la hoja ajustada, hasta que un borde de la hoja llega al centro de la vista: con cualquier zoom, la hoja nunca sale del todo.

  Los paneles flotantes de la derecha (propiedades) **empiezan debajo de la fila de arriba** (`--editor-float-offset`, 72 px desde el borde superior del lienzo: margen + píldora + margen) y llegan hasta el margen de abajo, así que nunca tapan Exportar; las esquinas de la derecha (`--top-right`, `--bottom-right`) y el riel del plano se corren solos para no quedar debajo del panel. El asistente no flota: es una columna del marco y el lienzo se achica. Los botones del riel son solo icono: ponle `aria-label` y un `title` con el atajo a cada uno.
- **Lo que se dibuja encima del plano** (selección, manijas, medidas) va en `z-index: var(--z-canvas-ui)`.
- **Capas**, siempre como variable: `--z-canvas-ui` 10, `--z-float` 20, `--z-panel` 30, `--z-menu` 50, `--z-dialog` 70, `--z-toast` 90. Un menú que sale de un panel usa `--z-menu`; no se sube el número del panel.
- **Medidas** del editor: `--editor-gap`, `--editor-inset-x`, `--editor-inset-top`, `--editor-pill-height`, `--editor-float-offset`, `--editor-edge-tab-width`, `--editor-side-width`, `--editor-bar-height`, `--editor-assistant-width`, `--editor-props-width`. Se usan, no se copian.
- El lienzo es un contenedor (`container-type: inline-size`): las piezas flotantes pueden usar `@container (max-width: …)`.

## No hagas

- No escribas colores (`#…`, `rgb()`), medidas sueltas, sombras ni `z-index` numéricos fuera de `tokens.css`. Si falta un valor, se agrega al token, no a tu archivo.
  - Excepción: el ancho de una `@media` o una `@container`, porque ahí no funcionan las variables. Se escribe el número y debe estar en la lista de puntos de quiebre de `tokens.css` (hoy 1100, 880 y 720 px de ancho, y 600, 560 y 520 px de alto).
- No dupliques ni «versiones» de una clase (`gw-btn-big`, `my-card`). Si no alcanza, se pide un modificador aquí.
- No pongas bordes propios ni sombras a tarjetas o paneles: el bloque ya trae su borde suave (`--ring-card`). No anides tarjetas dentro de tarjetas.
- No uses el azul como botón ni lo repartas en una zona: es para el foco y lo elegido. El ámbar no se usa fuera del logo.
- No pongas dos botones principales en la misma zona, ni cinco botones del mismo énfasis juntos.
- No uses emojis, iconos de otra librería ni caracteres (▾, ×, …) como iconos.
- No uses puntos suspensivos en los textos; di qué pasa y qué hacer («No pudimos cargar los proyectos. Reintenta.»).
- No muestres una cantidad inventada: sin escala es `—`.
- No quites el anillo de foco (`:focus-visible`). En campos y botones ya está resuelto.
- No cambies `gw-editor`, `gw-shell` ni `gw-page` desde una función: son del marco. Pide el cambio.
- No agregues modo oscuro ni paquetes de estilos.
- No subrayes nada (`text-decoration: underline`), ni enlaces ni al pasar el mouse: un enlace se reconoce por su peso, su color o su ícono.
- No expliques en la vista lo que va en la ayuda, ni pongas filtros en una fila propia, ni pintes filas de tabla con un fondo (ver «Densidad»).
