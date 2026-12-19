# Backend de cubicación de GravelWorks

## Reproducir la demo local de Río Negro

Desde la raíz del worktree con los datos en `data/` y Python 3.11 o superior:

    python3 -B backend/demo_astra_offline.py

Genera un JSON con la lista y huella de cinco planos del mandante, el
itemizado de una respuesta **simulada** y su verificación. No requiere red
ni credenciales. Aquí 1 de 5 es una cobertura del fixture, no del modelo.
No se calcula desviación: la oferta conocida corresponde a 20 viviendas
y el encargo a una sola. Para la primera prueba real, seguir
[Línea base Astra para PDF](#línea-base-astra-para-pdf-sin-usar-ocr-ni-marcas).

## Calibración de escala por vista

Primer componente aislado del backend. Recibe dos cotas comprobables de una
misma vista y del mismo render, con extremos en píxeles y unidades explícitas
(`m`, `cm`, `mm`). Devuelve metros por píxel desde la cota principal solo si
la cota de control concuerda. Si falta unidad, control o hay conflicto, no
devuelve escala. El valor de tolerancia se configura por corrida. El 2% de
la prueba de Río Negro es provisional, no un umbral de producción.

```sh
python3 -B -m unittest discover -s backend -v
```

La prueba de Río Negro usa marcas manuales de la lámina ARQ-VIV-01, plano de
vivienda, licitación 656-33-O125. Calibra con 4,91 m, contrasta con 3,20 m en
el otro eje y obtiene 1,807 m para V01 (texto de la cota: 1,80 m).
Este control geométrico usa una revisión manual del render y las cotas.
No es la ejecución de la línea base de Astra ni depende de su resultado.

## Contrato de extracción normalizada (v1)

El adaptador lleva coordenadas normalizadas del recorte exacto a píxeles,
valida identidad del render y conserva los textos de cota. El proceso que
genera el recorte proporciona su contexto; el extractor no lo redefine.
Una cota ausente se representa como null, sin inventar escala.

    python3 -B backend/calibrate_view.py backend/fixtures/rio_negro_normalized.json --normalized --tolerance 0.02

El fixture se anotó a mano y permite probar el flujo completo desde JSON;
no implica que un modelo u OCR haya detectado automáticamente las cotas.

## Prueba contra el motor de referencia

    PYTHONPATH=../gravelworks-takeoff/backend python3 -B -m unittest discover -s backend -v

El puente traduce longitud, área neta/bruta, volumen bruto y conteo al
contrato real de takeoff_quant. Requiere que el identificador del render
de la calibración coincida con las marcas, y que el espesor se entregue
explícitamente. Estas pruebas no extraen geometría del PDF.

## Recorrido reproducible y métricas

    PYTHONPATH=../gravelworks-takeoff/backend python3 -B backend/run_takeoff.py backend/fixtures/rio_negro_normalized.json backend/fixtures/rio_negro_takeoff_items.json --tolerance 0.02 > /tmp/gw-takeoff.json
    python3 -B backend/evaluate_takeoff.py /tmp/gw-takeoff.json backend/fixtures/rio_negro_takeoff_benchmark.json

Vivienda izquierda, cinco partidas seleccionadas: 3 medidas (un acceso y dos tipos de ventana), dos pendientes (radier y tabique). No es cobertura del expediente completo. No se compara contra la oferta que cubre las 20 viviendas. En evaluaciones del mismo alcance, el error relativo por partida es |motor - referencia| / referencia; con referencia cero se reporta solo diferencia absoluta. Ofertas y mediciones independientes se identifican por separado.

## OCR local opcional (macOS)

    swift backend/pdf_ocr.swift archivo.pdf 1 3000
    GW_TEST_PDF_OCR=1 python3 -B -m unittest discover -s backend -p test_pdf_ocr_smoke.py -v

Extrae texto y cajas normalizadas. Una caja de OCR no define los extremos
de la cota ni sus unidades: no activa la calibración por sí sola.

### Candidatos de cota desde OCR

    swift backend/pdf_ocr.swift archivo.pdf 1 3000 > /tmp/gw-ocr.json
    python3 -B backend/ocr_candidates.py /tmp/gw-ocr.json

Separamos la escala impresa de las etiquetas de longitud, rechazamos
unidades desconocidas o separadores ambiguos y nunca usamos la caja de
texto como los extremos de la cota. Solo pasa una unidad de vista si está
verificada por otra fuente; la revisión de extremos sigue siendo necesaria.

## Línea base Astra para PDF (sin usar OCR ni marcas)

Desde la raíz del worktree, con los expedientes públicos en data/:

    OWNER=data/Rio-Negro_y_Chaiten/GravelWorks-MercadoPublico/656-33-O125_Rio-Negro/mandante
    python3 -B backend/astra_baseline.py backend/fixtures/rio_negro_astra_work.json --owner-root "$OWNER" --offline-response backend/fixtures/rio_negro_astra_simulated.json > /tmp/gw-astra-estimate.json
    python3 -B backend/evaluate_takeoff.py /tmp/gw-astra-estimate.json backend/fixtures/rio_negro_takeoff_benchmark.json

La corrida anterior solo valida el contrato y pipeline; las respuestas son
simuladas. El comando no instala dependencias ni usa red. Para una corrida
real, usar --live en lugar de --offline-response únicamente en un entorno
autorizado para enviar los PDFs públicos a OpenAI, con
GRAVELWORKS_OPENAI_API_KEY de un proyecto autorizado. Nunca usar credenciales
corporativas. No se adjuntan ofertas, bases ni otros archivos al modelo.
La simulación se etiqueta y no es un resultado de precisión o completitud del modelo.

## Preparar referencias sin contaminar la entrada

    python3 -B backend/prepare_offer_proxy.py favet data/FAVET/FAVET_4794-3-LR26/contraste_arquitectura.csv

Es un diagnóstico preliminar por código y unidad. Para convertir las ofertas
en referencias evaluables, --review recibe JSON con scope, scope_basis,
required_item_ids y verified_offer_item_ids. Solo estos últimos aportan
comparaciones; todos los requeridos siguen en el denominador de cobertura.
Nunca pasar ese resultado al wrapper de Astra.

### Ejecutar Río Negro desde el Llavero de macOS

En Acceso a Llaveros, selecciona el llavero de inicio de sesión y crea
un ítem de contraseña: nombre `GravelWorks OpenAI API`, cuenta
`gravelworks`, contraseña = la clave API de tu proyecto. No pongas la
clave en un comando ni en el repositorio. Luego desde el worktree:

    zsh backend/run_rio_negro_live.zsh

Autoriza el acceso del comando al ítem si macOS lo pide. El resultado
se guarda en `data/_eval/` solo si la API devuelve un itemizado válido.
Úsalo solo en un entorno autorizado para enviar los planos a OpenAI.

### Alternativa temporal: archivo local ignorado

    zsh backend/run_rio_negro_live.zsh --configure
    zsh backend/run_rio_negro_live.zsh

El primer comando solicita la clave de forma silenciosa y la guarda en
`.env.gravelworks.local` con permisos privados de archivo. Es texto plano:
no compartir, sincronizar ni copiar al contenedor. El script no ejecuta el
archivo como código. Una variable inyectada en el entorno tiene precedencia.

## Los Boldos: contrato de cinco estados

`zsh backend/run_rio_negro_live.zsh --boldos-rich` ejecuta Astra con los seis
planos del mandante y el itemizado original sin cantidades en `data/`.
Es una llamada real. El resultado se escribe en un archivo nuevo y no se
transmiten los presupuestos de referencia ni resultados anteriores.

- `measured`: cantidad directa con evidencia.
- `calculated`: resultado de Python con fórmula, fuentes y unidades.
- `estimated`: cantidad completa con supuestos sujetos a validación.
- `partial`: alcance incompleto, acumulable o bruto aún sin ajustes.
- `pending`: cantidad nula, motivo y antecedente faltante.

El grafo recalcula derivados y conserva las limitaciones de las dependencias.
No se ejecutan fórmulas arbitrarias: solo operadores aritméticos y variables
permitidos. El puente geométrico anterior sigue disponible para medir marcas
explícitas; esta corrida no supone que el PDF entregue geometrías marcadas.
Río Negro y los JSON de dos estados siguen funcionando sin activar `--rich`.

Tras guardar la inferencia, `python3 -B backend/report_takeoff.py --help`
describe cómo generar JSON, CSV y Markdown comparativos en `data/_eval/`.
La comparación omite parciales frente a cantidades de alcance completo y
separa cantidades verificadas de estimaciones. El presupuesto de la hackatón
es una referencia ficticia, no una medición certificada.
