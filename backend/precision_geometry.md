# Control independiente del output de Astra: Parque Los Boldos

Método: leer planos DXF entregados por la organización, no el presupuesto.
No es levantamiento de terreno ni certificación de cantidades. El preflight
es deliberadamente acotado a DXF ASCII con metros declarados, marcas de
planta tipo y convenciones de capa presentes; no presume que representaciones
CAD arbitrarias tengan el mismo significado.

| Partida | Evidencia vista | Lectura defendible |
| --- | --- | --- |
| 4.11 puertas de acceso | ARQ-01: cuatro pares LINE+ARC en A-PUERTA, anclados en eje B con bisagras distintas. ARQ-01 declara planta tipo pisos 1 al 3; ARQ-03 muestra esos niveles. | 12 instancias identificadas por nivel y handle. Un arco y su hoja no son dos puertas. |
| 4.3 cielo falso en baños y cocinas | ARQ-01: 12 parejas de recintos y etiquetas de área (cuatro Baño 1, cuatro Baño 2, cuatro Cocina); 68,8 m² rotulados por planta tipo. | 206,4 m² de recintos rotulados como base, si el cielo coincide con la totalidad de estos recintos. No valida descontar shafts ni diferencias de instalación. |
| 3.6 radier | ARQ-01: ejes extremos 30 × 9 m, corredor exterior rotulado como losa en voladizo; 315 m² rotulados como superficie bruta de planta. EST-01 es de muros y losas de planta tipo. ARQ-03 es un corte esquemático, no delimita el hormigonado en contacto con el terreno. | 270 m² es una envolvente entre ejes, parcial como evidencia de la partida, no superficie neta del radier verificada. La planta de la fundación/radier o instrucción explícita de alcance sigue faltando. Los 315 m² no se reclasifican como radier por su sola presencia en arquitectura. |

Reproducir desde el worktree local (sin API), con los archivos del organizador instalados:

`python3 -B backend/dxf_preflight.py data/Hackathon/Parque_Los_Boldos/parque_los_boldos_mandante/ARQ-01_Planta_Tipo.dxf`

La salida conserva handles, coordenadas, instancias y textos de alcance.
