# Calibración de escala por vista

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
La revisión del render y las cotas es manual. No se incluye todavía la
detección con Astra, la API ni la integración con `takeoff_quant`.
