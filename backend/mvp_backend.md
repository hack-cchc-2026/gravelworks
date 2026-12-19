# Backend del demo · Parque Los Boldos

El recorte de cinco minutos conserva las **54 partidas** como alcance del
estudio, pero inspecciona tres casos: puertas, cielos húmedos y radier. Los dos
primeros tienen contraste DXF; el tercero tiene una discrepancia de alcance que
no debe resolverse con el presupuesto de referencia.

## Matriz de brechas

| Funcionalidad | Diagnóstico antes | Brecha y acción | Prioridad | Dependencia | Esfuerzo |
| --- | --- | --- | --- | --- | --- |
| Usar los antecedentes disponibles | Un encargo y seis PDF en una sola solicitud | Inventario con huellas, planificación por capítulo y selección de láminas, Astra por grupo, reconciliación global | P0 | Encargo oficial vacío y archivos locales | Medio |
| Medir y revisar elementos | Evidencia por partida; puente de geometría separado | Contrastar puertas y áreas rotuladas en DXF; casco geométrico no sustituye regla de radier. El motor de referencia sirve cuando existen marcas y escala verificables | P0 | Cotas, capas y repetición documental | Medio |
| Comparar precisión | Cobertura, desvíos y estados sin tolerancias pareadas | Mediana y tolerancias 1/5/10 % sobre referencias con cantidad y alcance comparables; misma cohorte antes/después aparte | P0 | Referencia sintética o medición profesional identificada | Bajo |
| Revisar, incluir y excluir | Estados técnicos y listas de supuestos/RFI; sin integración económica | Decisiones explícitas separadas del estado; parciales y pendientes no valorizados; notas y borrador | P0/P1 | Revisión de Roberto | Medio |
| Seleccionar PU | CSV históricos sin carga reproducible | Catálogo PostgreSQL idempotente; elegir equivalencia, moneda y base neta. Alternativa de PU manual | P1 | PostgreSQL autorizado y equivalencia profesional | Medio |
| Exportar e integrar | CLI y archivos locales, frontend con contrato existente | Rutas locales de evidencia, catálogo y propuesta/Excel desde corrida real guardada, sin modificar TypeScript | P1 | Cableado de Matías; despliegue de Joaco | Medio |
| ZIP/plantilla autónoma y entregables definitivos | Encargo preparado, una revisión por documento | Diferir ingesta general, preservación de una plantilla Excel original y cierre de oferta; usar plantilla generada en el demo | P2 | Validación adicional de datos y flujo | Alto |

Astra interpreta planos. Python organiza los trabajos, valida documentos y
unidades, calcula fórmulas, resuelve dependencias y compara. El profesional
resuelve las exclusiones de alcance y la equivalencia de PU. La rama no
incorpora una nueva infraestructura de agentes.

## Reproducción local

Desde la raíz de `gravelworks-calibration`. No se suben archivos ni se usan
credenciales al generar informes o iniciar el servidor.

```sh
B=data/Hackathon/Parque_Los_Boldos
OWNER="$B/parque_los_boldos_mandante"
BENCH="$B/referencias_no_enviar/presupuesto_referencia.json"
BASE=data/_eval/parque-los-boldos-v2-astra-live.wlYHl5
# Inventario y enrutamiento reproducible sin API:
python3 -B backend/staged_takeoff.py "$OWNER/encargo_sin_cantidades.json" --owner-root "$OWNER" --plan-only
# Para repetir la inferencia REAL (opcional; incurre en uso de API):
zsh backend/run_rio_negro_live.zsh --boldos-staged
# NEW = ruta impresa por el comando anterior.
# Referencias entran solo a estos informes posteriores.
# Si el alcance comprobado del radier sigue controvertido, exclúyelo solo de la métrica porcentual:
python3 -B backend/precision_metrics.py "$BASE" "$NEW" "$BENCH" --non-comparable 3.6
python3 -B backend/report_takeoff.py "$BASE" "$NEW" "$BENCH" data/_eval/boldos-nueva-comparacion --work "$OWNER/encargo_sin_cantidades.json"
python3 -B backend/dxf_preflight.py "$OWNER/ARQ-01_Planta_Tipo.dxf"
python3 -B backend/price_catalog.py --data-root data
```

Catálogo: `backend/price_catalog.py --sql` genera transacción reproducible.
`--load` requiere `psql` y las variables de conexión de la base autorizada;
no hay que introducir la clave de OpenAI ni PU de referencia en el motor.

### Contrato para Matías

Servidor de demo solo en loopback; no sustituye las rutas del cliente actual.
Usar una misma procedencia o proxy en el despliegue aprobado. El CLI permite
abrir un resultado real guardado y no vuelve a llamar al modelo.

```sh
python3 -B backend/demo_api.py --takeoff "$NEW" \
  --prices data/_eval/pu-candidatos-demo.json \
  --audit data/_eval/los-boldos-geometry-preflight.json
```

| Ruta | Respuesta |
| --- | --- |
| `GET /api/backend-demo/takeoff` | Corrida guardada: inventario, trazabilidad, unidades, supuestos, faltantes y estados |
| `GET /api/backend-demo/audit` | Contraste DXF guardado, separado del resultado del modelo |
| `GET /api/backend-demo/prices?unit=m2` | Candidatos por unidad, no equivalencia confirmada |
| `POST /api/backend-demo/proposal` | Borrador y notas; requiere decisiones, no altera el resultado |
| `POST /api/backend-demo/proposal?format=xlsx` | Plantilla de Excel de presupuesto y notas |

Ejemplo de cuerpo con **ninguna aprobación**: `{"currency":"CLP","gg_rate":"0.15","utility_rate":"0.10","decisions":[]}`.
Una decisión por partida usa `id,include,reason,quantity_approved,price_id,
technical_compatible,basis_compatible,is_net`. No usar campos de aprobación de
manera automática. Si no hay precio compatible, la línea queda pendiente o
admite `manual_price` con `unit,currency,unit_price,source` explícitos.
`uf_clp` es el valor manual necesario al mezclar CLP y UF. Las tasas se pasan
como fracciones. El borrador suma solo líneas valorizadas.

Mantener visible que el presupuesto de Los Boldos es sintético. Los valores
brutos DXF son control documental, no una medición profesional certificada ni
una razón para resolver la relación corredor–radier sin antecedentes.

Si una especialidad llegó al límite de salida, guarda su corrida original y
usa `zsh backend/run_rio_negro_live.zsh --boldos-resume RUTA`: reejecuta solo
los códigos que fallaron en lotes acotados. No envía cantidades previas a la
API. Los intentos fallidos y su consumo se conservan aparte del resultado.

## Resultado de la prueba real y versión recomendada

Base preservada: `parque-los-boldos-v2-astra-live.wlYHl5`. El enrutamiento por
especialidad no mejoró el conjunto: después de reintentar solo arquitectura
por un límite de salida, produjo 5 verificadas y 28 aprovechables, frente a
12 y 31. Las cinco verificadas comunes, excluyendo el radier por diferencia
de alcance, estuvieron dentro de 1 % en ambas ejecuciones frente a la planilla
sintética. Esto no demuestra mayor precisión. El contraste DXF confirma
12 instancias de puertas y 206,4 m² de áreas húmedas rotuladas. No demuestra
el alcance del cielo neto. El radier, 270 m² entre ejes, queda parcial y no
valorizable en la revisión de demo.

```sh
NEW=data/_eval/parque-los-boldos-resumed-astra-live.i88J1P
python3 -B backend/prepare_demo_takeoff.py \
  data/_eval/parque-los-boldos-v2-astra-live.wlYHl5 "$NEW" \
  data/_eval/los-boldos-geometry-preflight.json > data/_eval/los-boldos-demo-takeoff.json
python3 -B backend/demo_api.py --takeoff data/_eval/los-boldos-demo-takeoff.json \
  --prices data/_eval/pu-candidatos-demo.json \
  --audit data/_eval/los-boldos-geometry-preflight.json
```

El archivo del demo es un **montaje local trazable de dos ejecuciones reales** y
un contraste DXF, no una tercera inferencia ni una aprobación profesional. Los
originales se preservan. Revisar 4.11 (identidades DXF), 4.3 (alcance neto) y 3.6
(límites del radier) antes de valorizar. El borrador XLSX no elige un PU para
demostrar un total definitivo. Se verificó la carga seca de 472 candidatos, no
un servidor PostgreSQL real. El adaptador HTTP no está integrado al frontend
ni desplegado.
