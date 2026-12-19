# Reglas de la OGUC en la «Revisión de norma»

Catálogo que usa la pestaña **Norma** (etapa Licitar). El código está en `frontend/src/norma/rules.ts` (catálogo) y `evaluate.ts` (evaluación). Este documento es su respaldo: de dónde salió cada regla, qué dice, y qué dato de GravelWorks la verifica.

## Fuente

- **Texto leído:** Ordenanza General de Urbanismo y Construcciones (D.S. N.º 47 de 1992, MINVU), texto consolidado que publica el MINVU, «OGUC Octubre 2026», actualizado al D.S. N.º 68 (D.O. 02.10.2026).
  `https://www.minvu.gob.cl/wp-content/uploads/2019/05/OGUC-Octubre-2026-D.S.-N%C2%B068-D.O.-02-10-2026_JCB_RLP-22-10-26.pdf`
- **Fecha de consulta:** 19-12-2026.
- **No se usó** la Biblioteca del Congreso (bcn.cl/leychile): su página no cargó para el lector automático, así que no se cita como fuente.
- **Ediciones anteriores:** el catálogo se armó primero sobre el texto de marzo de 2026 (D.S. N.º 2) y se pasó al de octubre de 2026 (D.S. N.º 68), que es el que publica hoy el MINVU en su página de la OGUC. Las citas no cambiaron; solo cambiaron los números de página (más cinco en casi todo el texto). Antes de presentar, conviene abrir esa página y comparar la fecha por si salió una edición más nueva.
- Las citas son de la norma pública, de 25 palabras o menos, y se comprobaron una por una contra el texto extraído del PDF de octubre de 2026 (cada cita aparece tal cual en la página que indica el enlace). Los números de página son los del PDF.

## Cómo se lee el plano

- El plano no dice para qué es el edificio ni tiene recintos. Por eso la pantalla pide el **tipo de edificación** (vivienda unifamiliar, edificio colectivo de viviendas, edificio de uso público/oficinas/comercio, local escolar) y las reglas quedan **No verificables** hasta que se elige, y el marcador pide elegirlo en vez de decir «0 de 0 cumplen». Cada artículo se aplica solo a los tipos que su propio texto nombra.
- Los datos salen de las **partidas con formas en la hoja** elegida (alto y ancho en pulgadas, convertidos a metros y redondeados al milímetro), y de la pendiente de la partida. Las partidas se reconocen por su nombre: muro o tabique (lineal; se descartan cierros, antepechos, muros de contención y similares), pasillo y escalera (lineales; el ancho es el campo «ancho» de la partida), rampa, puerta (conteo; ancho y alto de la hoja).
- **La huella y la contrahuella no se verifican**: en la app el alto y la profundidad de una partida son el tamaño de la pieza (en una de área, el alto es el espesor), no la altura y la pisada de un peldaño. Quedan «No verificable» hasta que haya un campo para ellas.
- **Locales escolares:** el art. 4.5.1 hace prevalecer el Capítulo 5 sobre las normas generales que regulan lo mismo, y manda cumplir el art. 4.1.7. El art. 4.1.1 no nombra a los locales escolares: en un colegio la regla 1 no se evalúa y no se dice que los demás locales la sigan. Las reglas generales que el Capítulo 5 reemplaza (4.1.1, pasillos, escaleras, puertas de escape) quedan «No verificable» en un colegio, con el artículo que las reemplaza, y el art. 4.1.7 sí se evalúa. «No aplica» se usa solo cuando el texto excluye al tipo de edificación.
- **Cada dato prueba solo lo que es.** La pantalla nunca dice «Cumple» ni «No cumple» donde el plano no lo prueba: muestra lo que dice la partida («La partida dice: 2,34 m») y deja la regla en **«No verificable con este plano»**.
  - **Alturas (4.1.1, 4.5.6, 4.2.6):** el alto de una partida es el del elemento, no la altura de piso a cielo del local en obra terminada (el cielo falso y el pavimento la bajan, y un muro puede pasar el cielo). Siempre «No verificable», con la medida.
  - **Ancho de pasillos y escaleras (4.2.18, 4.2.10):** el ancho exigido depende de la carga de ocupación, que el plano no trae. Siempre «No verificable», con la medida.
  - **Rampas (4.2.20, 4.1.7 n.2):** solo se juzga una partida de rampa cuyo nombre diga que es de evacuación (o accesible); una rampa vehicular, o una que no lo dice, queda «No verificable» con su pendiente. Un «No cumple» exige un nombre que la señale.
  - **Pasillos hacia atención de público (4.1.7 n.1):** 1,50 m aplica solo si el pasillo lleva a atención de público. Un pasillo «accesible» de 1,20 m no es un «No cumple»; solo lo es uno cuyo nombre diga público o atención de público.
  - **Puertas:** el ancho de una partida de puertas es nominal y el libre nunca es mayor: un nominal bajo el límite es un «No cumple» seguro (si el nombre la señala), pero uno sobre el límite deja el libre sin comprobar. Por eso 4.1.7 numeral 4 queda «No verificable» con puertas de 0,90 m o más. El numeral 4 da las mismas medidas a las puertas de escape y a las correderas, pero «corredera» sola en un nombre no prueba nada (un clóset también corre): se juzga una puerta de acceso, ingreso, entrada o escape. En 4.2.24 la puerta de salida de la escalera, en el piso de salida, pide 0,90 m de hoja (tercer inciso): una hoja de 0,85 a 0,89 m ya no da «Cumple», queda «No verificable» porque el plano no dice cuál puerta es esa.
- **Una palabra del nombre es una pista, no una prueba.** «Salida» sola no es escape: cuenta junto a evacuación, emergencia o escape, o en «salida de escalera» y «salida del edificio» (por eso «Puerta salida a balcón» y «Rampa salida subterráneo» no se juzgan). Los nombres con clóset, baño, ducha, bodega, balcón, terraza, patio o logia nunca son la puerta, rampa o pasillo de una regla. Un término negado con «no» o «sin» delante («Pasillo sin atención de público») no cuenta.
- Una regla de una puerta o pasillo que el plano no distingue (¿es de escape? ¿lleva a atención de público?) solo es «No cumple» si el nombre de la partida la señala («Puerta de escape», «Pasillo de atención de público»); si no, queda «No verificable» con el motivo. Si todas las puertas pasan, las de escape también pasan.

## Catálogo (16 reglas sobre 13 artículos)

Los 13 artículos son 4.1.1, 4.1.2, 4.1.4, 4.1.7 (numerales 1, 2 y 4), 4.2.6, 4.2.10, 4.2.11 (numeral 2, huella y contrahuella), 4.2.18, 4.2.20, 4.2.24, 4.5.6, 4.5.13 y 4.5.14.

Estado de verificación con los datos de hoy: **V** = el plano puede responderla (cumple o no cumple); **NV** = hoy queda No verificable en el caso típico, con el motivo.

| # | Tema | Artículo | Límite | Aplica a | Dato que la verifica | Hoy |
|---|---|---|---|---|---|---|
| 1 | Alturas | art. 4.1.1 | 2,30 m de piso a cielo | vivienda, colectiva, público | alto de la partida de muros (se muestra) | NV |
| 2 | Alturas | art. 4.5.6, inciso final | 2,20 m de piso a cielo | escolar | alto de la partida de muros (se muestra) | NV |
| 3 | Alturas | art. 4.2.6 | 2,10 m libres en vías de evacuación | colectiva, público | alto de la partida lineal de pasillos (se muestra) | NV |
| 4 | Circulaciones | art. 4.2.18 | pasillos de 1,10 m | colectiva, público | ancho de la partida lineal de pasillos y carga de ocupación (el plano no la trae) | NV |
| 5 | Circulaciones | art. 4.2.10 | escalera de 1,10 m (hasta 50 personas) | colectiva, público | ancho de la partida lineal de escaleras y carga de ocupación (el plano no la trae) | NV |
| 6 | Circulaciones | art. 4.2.11, numeral 2 | huella de 0,28 m | colectiva, público | huella de cada peldaño (el plano no la trae) | NV |
| 7 | Circulaciones | art. 4.2.11, numeral 2 | contrahuella entre 0,13 y 0,18 m | colectiva, público | contrahuella de cada peldaño (el plano no la trae) | NV |
| 8 | Circulaciones | art. 4.2.20 | pendiente de 12 % como máximo | colectiva, público | pendiente de una rampa cuyo nombre diga evacuación | V si la rampa lo dice |
| 9 | Puertas | art. 4.1.7, numeral 4 | 0,90 m libre de paso | colectiva, público | ancho de la partida de puertas | NV (el libre no se mide) salvo puerta de acceso, de escape o corredera bajo 0,90 m |
| 10 | Puertas | art. 4.2.24 | hoja de 0,85 m y alto de 2,00 m | colectiva, público | ancho y alto de la partida de puertas | V si todas miden 0,90 m o más y 2,00 m de alto (0,85 a 0,89 m: NV) |
| 11 | Puertas | art. 4.5.13 | hoja de 0,90 m (0,80 m en parvularios); en dos hojas, 0,60 m cada una | escolar | ancho de la partida de puertas | V si todas miden 1,20 m o más (0,80 a 1,19 m: NV) |
| 12 | Puertas | art. 4.5.14 | vano de 2,00 m de alto | escolar | alto de la partida de puertas | V si todas pasan |
| 13 | Iluminación y ventilación | art. 4.1.2 | al menos una ventana por local habitable | vivienda, colectiva, público | ventanas por recinto | NV (no hay recintos) |
| 14 | Iluminación y ventilación | art. 4.1.4 | aberturas de 1/12 del piso del local | público | área de ventanas y de piso por recinto | NV (no hay recintos) |
| 15 | Accesibilidad | art. 4.1.7, numeral 1 | pasillos hacia atención de público de 1,50 m | público | ancho de la partida de pasillos | V si hay pasillos (No cumple solo si el nombre dice público) |
| 16 | Accesibilidad | art. 4.1.7, numeral 2 | rampa de 8 % en tramos de hasta 9 m (12 % en 1,5 m) | colectiva, público | pendiente de una rampa cuyo nombre diga accesible | V si la rampa lo dice |

En Quinta Monroy (partidas: muros, puertas, ventanas, losa), con «Edificio colectivo de viviendas», responde una sola regla, la 10 (puertas de 0,90 m por 2,00 m): «1 de 1 cumplen». La altura de los muros (2,34 m) se muestra, pero la regla 1 queda «No verificable con este plano». Con «Vivienda unifamiliar» no responde ninguna.

El tipo «uso público» sigue la definición de la propia OGUC (art. 1.1.2): edificio con destino de equipamiento y carga de ocupación total superior a 100 personas; por eso la opción dice «más de 100 personas de carga de ocupación». El art. 4.1.7 alcanza además a todo edificio que preste un servicio a la comunidad y a las edificaciones colectivas.

«Aplica a» es el alcance del propio artículo; «escolar» se agrega en las reglas generales que el art. 4.5.1 deja vigentes o que el Capítulo 5 reemplaza (en ese caso queda No verificable con el motivo).

## Citas y páginas del PDF

1. **Art. 4.1.1** (p. 241): «Los locales habitables tendrán una altura mínima de piso a cielo, medida en obra terminada, de 2,30 m». La misma frase exceptúa las pasadas bajo vigas e instalaciones horizontales y las áreas menores bajo techumbres inclinadas.
2. **Art. 4.5.6, inciso final** (p. 332): «deberán tener, además, una altura mínima de 2,20 m de piso a cielo». Alcanza a salas de actividades, de clases, talleres, laboratorios y bibliotecas.
3. **Art. 4.2.6** (p. 292): «La altura mínima libre interior de las vías de evacuación será de 2,10 m medidos verticalmente en obra terminada».
4. **Art. 4.2.18** (p. 297): «calculado conforme a la carga de ocupación de la superficie servida, con un ancho mínimo de 1,10 m». El mínimo es 1,10 m; el cálculo por carga (medio centímetro por persona) puede pedir más.
5. **Art. 4.2.10** (p. 294): «La cantidad y ancho mínimo requerido para las escaleras que forman parte de una vía de evacuación, conforme a la carga de ocupación». El valor sale de la tabla del artículo: hasta 50 personas, 1 escalera de 1,10 m; de 51 a 100, 1,20 m; y así hasta 1,50 m para 201 a 250; desde 251 personas son 2 escaleras.
6. **Art. 4.2.11, numeral 2** (p. 295): «Los peldaños tendrán un ancho de huella no inferior a 0,28 m en proyección horizontal».
7. **Art. 4.2.11, numeral 2** (p. 295): «una altura de contrahuella no mayor a 0,18 m ni menor a 0,13 m».
8. **Art. 4.2.20** (p. 297): «tendrán una pendiente máxima de 12%». Para las rampas previstas como recorrido de evacuación.
9. **Art. 4.1.7, numeral 4** (p. 249): «deberán tener un ancho libre de paso de 0,90 m, resistente al impacto». El sujeto de la frase son las puertas de ingreso al edificio o a las unidades y recintos de edificación colectiva que consulten atención de público; el mismo numeral pide 0,90 m libres a las puertas interiores de acceso a unidades residenciales de edificación colectiva.
10. **Art. 4.2.24** (p. 298): «Las puertas de escape tendrán un ancho nominal de hoja no menor a 0,85 m y un alto no menor de 2 m». El mismo artículo exige un ancho libre de salida de al menos 0,80 m (no se verifica: el libre no se mide). El tercer inciso pide 0,90 m de hoja para la puerta de salida de la escalera de evacuación en el piso de salida del edificio.
11. **Art. 4.5.13** (p. 341): «El ancho mínimo de la hoja de puerta será el que se indica en la tabla siguiente». La tabla: parvulario, 0,80 m; general básico, medio, superior, educación de adultos y hogar estudiantil, 0,90 m. La tabla da una hoja de 0,80 m (parvulario) o 0,90 m (los demás niveles) y, en dos hojas, 0,60 m cada una. Bajo 0,80 m es «No cumple» en cualquier nivel y con una o dos hojas (si el nombre de la partida la señala como puerta de un recinto docente); desde 1,20 m cumple con una o dos hojas; entre 0,80 y 1,20 m queda «No verificable» porque el plano no dice el nivel ni cuántas hojas tiene la puerta.
12. **Art. 4.5.14** (p. 341): «Todas las puertas a que se refiere el presente Capítulo tendrán un vano de altura mínima de 2 m».
13. **Art. 4.1.2** (p. 241): «Los locales habitables deberán tener, al menos, una ventana que permita la entrada de aire y luz del exterior». El mismo artículo admite excepciones (ventanas fijas con ductos o aire acondicionado, salas de reunión o de venta y locales de centros comerciales cerrados con climatización).
14. **Art. 4.1.4** (p. 242): «El área mínima de estas aberturas no será inferior a la duodécima parte del área del piso del local». Es para la ventilación de locales habitables de carácter industrial o comercial hacia patios, vías, escotillas o linternas.
15. **Art. 4.1.7, numeral 1** (p. 246): «que contemplen atención de público, tendrán un ancho mínimo de 1,50 m». La frase completa se refiere a los pasillos de la ruta accesible que conducen a unidades o recintos con atención de público. El mismo numeral fija 1,10 m y 2,10 m de alto mínimos para la ruta accesible.
16. **Art. 4.1.7, numeral 2** (p. 246): «La pendiente de la rampa será de un 8%, pudiendo llegar con ésta a 9 m de largo». Para un largo de 1,5 m la pendiente puede subir hasta 12 %; i % = 12,8 − 0,5333·L. Pendientes menores a 5 % se consideran planos inclinados.

## Qué se buscó y no se incluyó

- **Proporción de ventanas con el piso en vivienda:** el texto vigente no la trae. El art. 4.1.2 pide solo «al menos una ventana». Las proporciones que existen son la 1/12 del art. 4.1.4 (comercio e industria) y las del art. 4.5.5 (locales escolares, según región); esta última se dejó fuera porque su tabla depende de la región del proyecto, que GravelWorks no tiene.
- **Barandas (art. 4.2.7, 0,95 m):** el MINVU tiene en consulta una modificación de los arts. 4.2.1 y 4.2.7. No se pudo confirmar si ya se publicó, y la exactitud manda sobre la cantidad.
- **Ancho libre de salida de las puertas de escape (art. 4.2.24, inciso 2, 0,80 m) y baño accesible (art. 4.1.7, numeral 6):** piden el ancho libre o la distribución del recinto; el plano no los mide.
- **Ascensores (art. 4.1.11), ducto de ventilación de 0,16 m² (art. 4.1.3), distancias a la escalera (arts. 4.2.13 y 4.2.17), pasamanos (art. 4.2.11, numeral 1):** el plano no trae el dato.
- **Resistencia al fuego, transmitancia térmica y acústica (Capítulo 3 y arts. 4.1.5, 4.1.6 y 4.1.10):** son de especificación técnica, no de geometría de planta.
