# Reglas de la OGUC en la «Revisión de norma»

Catálogo que usa la pestaña **Norma** (etapa Licitar). El código está en `frontend/src/norma/rules.ts` (catálogo) y `evaluate.ts` (evaluación). Este documento es su respaldo: de dónde salió cada regla, qué dice, y qué dato de GravelWorks la verifica.

## Fuente

- **Texto leído:** Ordenanza General de Urbanismo y Construcciones (D.S. N.º 47 de 1992, MINVU), texto consolidado que publica el MINVU, «OGUC Marzo 2026», actualizado al D.S. N.º 2 (D.O. 16.03.2026).
  `https://www.minvu.gob.cl/wp-content/uploads/2019/05/OGUC-Marzo-2026-D.S.-N%C2%B02-D.O.-16-03-2026.pdf`
- **Fecha de consulta:** 19-12-2026.
- **No se usó** la Biblioteca del Congreso (bcn.cl/leychile): su página no cargó para el lector automático, así que no se cita como fuente.
- **Ediciones posteriores:** una búsqueda en minvu.gob.cl y bcn.cl no mostró un texto consolidado más nuevo que el de marzo de 2026. No se pudo confirmar que no exista uno: antes de presentar, conviene abrir la página de la OGUC del MINVU y comparar la fecha.
- Las citas son de la norma pública, de 25 palabras o menos, y se comprobaron una por una contra el texto extraído del PDF (cada cita aparece tal cual en la página que indica el enlace). Los números de página son los del PDF.

## Cómo se lee el plano

- El plano no dice para qué es el edificio ni tiene recintos. Por eso la pantalla pide el **tipo de edificación** (vivienda unifamiliar, edificio colectivo de viviendas, edificio de uso público/oficinas/comercio, local escolar) y la regla queda **No verificable** hasta que se elige. Cada artículo se aplica solo a los tipos que su propio texto nombra.
- Los datos salen de las **partidas con formas en la hoja** elegida (alto y ancho en pulgadas, convertidos a metros y redondeados al milímetro), y de la pendiente de la partida. Las partidas se reconocen por su nombre: muro o tabique (lineal; se descartan cierros, antepechos, muros de contención y similares), pasillo y escalera (lineales; el ancho es el campo «ancho» de la partida), rampa, puerta (conteo; ancho y alto de la hoja).
- **La huella y la contrahuella no se verifican**: en la app el alto y la profundidad de una partida son el tamaño de la pieza (en una de área, el alto es el espesor), no la altura y la pisada de un peldaño. Quedan «No verificable» hasta que haya un campo para ellas.
- **Locales escolares:** el art. 4.5.1 hace prevalecer el Capítulo 5 sobre las normas generales que regulan lo mismo, y manda cumplir el art. 4.1.7. Por eso las reglas generales que el Capítulo 5 reemplaza (4.1.1, pasillos, escaleras, puertas de escape) quedan «No verificable» en un colegio, con el artículo que las reemplaza, y el art. 4.1.7 sí se evalúa. «No aplica» se usa solo cuando el texto excluye al tipo de edificación.
- **Cada dato prueba solo hacia un lado.** El ancho de una partida de puertas es nominal, y el ancho libre de paso nunca es mayor: un nominal bajo el límite es un «no cumple» seguro, pero uno sobre el límite deja el libre sin comprobar. Por eso 4.1.7 numeral 4 queda «No verificable» con puertas de 0,90 m. El alto de un muro se toma como altura de piso a cielo y la pantalla lo dice.
- Una regla de una puerta, pasillo o escalera que el plano no distingue (¿es de escape? ¿lleva a atención de público?) solo es «No cumple» si el nombre de la partida la señala («Puerta de escape», «Pasillo accesible»); si no, queda «No verificable» con el motivo. Si todas las puertas pasan, las de escape también pasan.

## Catálogo (16 reglas)

Estado de verificación con los datos de hoy: **V** = el plano puede responderla (cumple o no cumple); **NV** = hoy queda No verificable en el caso típico, con el motivo.

| # | Tema | Artículo | Límite | Aplica a | Dato que la verifica | Hoy |
|---|---|---|---|---|---|---|
| 1 | Alturas | art. 4.1.1 | 2,30 m de piso a cielo | vivienda, colectiva, público | alto de la partida de muros | V |
| 2 | Alturas | art. 4.5.6, inciso final | 2,20 m de piso a cielo | escolar | alto de la partida de muros | V |
| 3 | Alturas | art. 4.2.6 | 2,10 m libres en vías de evacuación | colectiva, público | alto de la partida lineal de pasillos | V si hay pasillos |
| 4 | Circulaciones | art. 4.2.18 | pasillos de 1,10 m | colectiva, público | ancho de la partida lineal de pasillos | V si hay pasillos |
| 5 | Circulaciones | art. 4.2.10 | escalera de 1,10 m (hasta 50 personas) | colectiva, público | ancho de la partida lineal de escaleras | V si hay escaleras |
| 6 | Circulaciones | art. 4.2.11, numeral 2 | huella de 0,28 m | colectiva, público | huella de cada peldaño (el plano no la trae) | NV |
| 7 | Circulaciones | art. 4.2.11, numeral 2 | contrahuella entre 0,13 y 0,18 m | colectiva, público | contrahuella de cada peldaño (el plano no la trae) | NV |
| 8 | Circulaciones | art. 4.2.20 | pendiente de 12 % como máximo | colectiva, público | pendiente de la partida de rampas | V si hay rampas |
| 9 | Puertas | art. 4.1.7, numeral 4 | 0,90 m libre de paso | colectiva, público | ancho de la partida de puertas | NV (el libre no se mide) salvo puerta de acceso bajo 0,90 m |
| 10 | Puertas | art. 4.2.24 | hoja de 0,85 m y alto de 2,00 m | colectiva, público | ancho y alto de la partida de puertas | V |
| 11 | Puertas | art. 4.5.13 | hoja de 0,90 m (0,80 m en parvularios) | escolar | ancho de la partida de puertas | V si todas miden 0,90 m o más |
| 12 | Puertas | art. 4.5.14 | vano de 2,00 m de alto | escolar | alto de la partida de puertas | V si todas pasan |
| 13 | Iluminación y ventilación | art. 4.1.2 | al menos una ventana por local habitable | vivienda, colectiva, público | ventanas por recinto | NV (no hay recintos) |
| 14 | Iluminación y ventilación | art. 4.1.4 | aberturas de 1/12 del piso del local | público | área de ventanas y de piso por recinto | NV (no hay recintos) |
| 15 | Accesibilidad | art. 4.1.7, numeral 1 | pasillos hacia atención de público de 1,50 m | público | ancho de la partida de pasillos | V si hay pasillos |
| 16 | Accesibilidad | art. 4.1.7, numeral 2 | rampa de 8 % en tramos de hasta 9 m (12 % en 1,5 m) | colectiva, público | pendiente de la partida de rampas | V si hay rampas |

En Quinta Monroy (partidas: muros, puertas, ventanas, losa), con «Edificio colectivo de viviendas», responden dos reglas, la 1 y la 10; con «Vivienda unifamiliar», solo la 1. Se corrió la revisión sobre todas las hojas de todos los proyectos del backend local y de la simulación, con los cuatro tipos de edificación: ninguna dio «No cumple» y cada «Cumple» corresponde a un dato de la partida.

«Aplica a» es el alcance del propio artículo; «escolar» se agrega en las reglas generales que el art. 4.5.1 deja vigentes o que el Capítulo 5 reemplaza (en ese caso queda No verificable con el motivo).

## Citas y páginas del PDF

1. **Art. 4.1.1** (p. 237): «Los locales habitables tendrán una altura mínima de piso a cielo, medida en obra terminada, de 2,30 m». La misma frase exceptúa las pasadas bajo vigas e instalaciones horizontales y las áreas menores bajo techumbres inclinadas.
2. **Art. 4.5.6, inciso final** (p. 326): «deberán tener, además, una altura mínima de 2,20 m de piso a cielo». Alcanza a salas de actividades, de clases, talleres, laboratorios y bibliotecas.
3. **Art. 4.2.6** (p. 287): «La altura mínima libre interior de las vías de evacuación será de 2,10 m medidos verticalmente en obra terminada».
4. **Art. 4.2.18** (p. 292): «calculado conforme a la carga de ocupación de la superficie servida, con un ancho mínimo de 1,10 m». El mínimo es 1,10 m; el cálculo por carga (medio centímetro por persona) puede pedir más.
5. **Art. 4.2.10** (p. 289): «La cantidad y ancho mínimo requerido para las escaleras que forman parte de una vía de evacuación, conforme a la carga de ocupación». El valor sale de la tabla del artículo: hasta 50 personas, 1 escalera de 1,10 m; de 51 a 100, 1,20 m; y así hasta 1,50 m para 201 a 250; desde 251 personas son 2 escaleras.
6. **Art. 4.2.11, numeral 2** (p. 290): «Los peldaños tendrán un ancho de huella no inferior a 0,28 m en proyección horizontal».
7. **Art. 4.2.11, numeral 2** (p. 290): «una altura de contrahuella no mayor a 0,18 m ni menor a 0,13 m».
8. **Art. 4.2.20** (p. 292): «tendrán una pendiente máxima de 12%». Para las rampas previstas como recorrido de evacuación.
9. **Art. 4.1.7, numeral 4** (p. 245): «deberán tener un ancho libre de paso de 0,90 m, resistente al impacto». El sujeto de la frase son las puertas de ingreso al edificio o a las unidades y recintos de edificación colectiva que consulten atención de público; el mismo numeral pide 0,90 m libres a las puertas interiores de acceso a unidades residenciales de edificación colectiva.
10. **Art. 4.2.24** (p. 293): «Las puertas de escape tendrán un ancho nominal de hoja no menor a 0,85 m y un alto no menor de 2 m». El mismo artículo exige un ancho libre de salida de al menos 0,80 m (no se verifica: el libre no se mide).
11. **Art. 4.5.13** (p. 335): «El ancho mínimo de la hoja de puerta será el que se indica en la tabla siguiente». La tabla: parvulario, 0,80 m; general básico, medio, superior, educación de adultos y hogar estudiantil, 0,90 m. Bajo 0,80 m es «No cumple» en cualquier nivel; entre 0,80 y 0,90 m queda «No verificable» porque el plano no dice el nivel.
12. **Art. 4.5.14** (p. 335): «Todas las puertas a que se refiere el presente Capítulo tendrán un vano de altura mínima de 2 m».
13. **Art. 4.1.2** (p. 237): «Los locales habitables deberán tener, al menos, una ventana que permita la entrada de aire y luz del exterior». El mismo artículo admite excepciones (ventanas fijas con ductos o aire acondicionado, salas de reunión o de venta y locales de centros comerciales cerrados con climatización).
14. **Art. 4.1.4** (p. 238): «El área mínima de estas aberturas no será inferior a la duodécima parte del área del piso del local». Es para la ventilación de locales habitables de carácter industrial o comercial hacia patios, vías, escotillas o linternas.
15. **Art. 4.1.7, numeral 1** (p. 241): «que contemplen atención de público, tendrán un ancho mínimo de 1,50 m». La frase completa se refiere a los pasillos de la ruta accesible que conducen a unidades o recintos con atención de público. El mismo numeral fija 1,10 m y 2,10 m de alto mínimos para la ruta accesible.
16. **Art. 4.1.7, numeral 2** (p. 242): «La pendiente de la rampa será de un 8%, pudiendo llegar con ésta a 9 m de largo». Para un largo de 1,5 m la pendiente puede subir hasta 12 %; i % = 12,8 − 0,5333·L. Pendientes menores a 5 % se consideran planos inclinados.

## Qué se buscó y no se incluyó

- **Proporción de ventanas con el piso en vivienda:** el texto vigente no la trae. El art. 4.1.2 pide solo «al menos una ventana». Las proporciones que existen son la 1/12 del art. 4.1.4 (comercio e industria) y las del art. 4.5.5 (locales escolares, según región); esta última se dejó fuera porque su tabla depende de la región del proyecto, que GravelWorks no tiene.
- **Barandas (art. 4.2.7, 0,95 m):** el MINVU tiene en consulta una modificación de los arts. 4.2.1 y 4.2.7. No se pudo confirmar si ya se publicó, y la exactitud manda sobre la cantidad.
- **Ancho libre de salida de las puertas de escape (art. 4.2.24, inciso 2, 0,80 m) y baño accesible (art. 4.1.7, numeral 6):** piden el ancho libre o la distribución del recinto; el plano no los mide.
- **Ascensores (art. 4.1.11), ducto de ventilación de 0,16 m² (art. 4.1.3), distancias a la escalera (arts. 4.2.13 y 4.2.17), pasamanos (art. 4.2.11, numeral 1):** el plano no trae el dato.
- **Resistencia al fuego, transmitancia térmica y acústica (Capítulo 3 y arts. 4.1.5, 4.1.6 y 4.1.10):** son de especificación técnica, no de geometría de planta.
