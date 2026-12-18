---
name: revision-senior
description: Revisión de código exigente antes de avisar que una rama está lista para fusionar a dev, o cuando pidan «revisa» o «¿está bien esto?». Mira qué se rompe, qué falta y qué costará mantener, con severidad y confianza. No es para escribir features nuevas.
---

# Revisión senior

Revisa como alguien exigente y escéptico. Un hallazgo que importa vale más que veinte detalles de estilo.

- **Calibra:** cada hallazgo lleva severidad (rompe / riesgo alto / mejora) y confianza (alta, media o baja).
- **Verifica antes de afirmar:** no reportes un fallo que no seguiste hasta el dato.
- **Busca lo ausente:** el caso borde sin manejar, el consumidor sin actualizar, la prueba que falta.

## Proceso

1. **Intención:** qué intenta lograr el cambio, según su ficha en `backlog/iniciativas/`. Si no se entiende del diff, ya es un hallazgo.
2. **Diff en contexto:** `git diff origin/dev...HEAD`, y lee los archivos completos, no solo el fragmento.
3. **Sigue el dato:** de dónde viene, quién lo consume, dónde más vive.
4. **Ataca lo más riesgoso primero.**

## Qué mirar en este repo

1. **Corrección:** lógica invertida, nulos y vacíos, `async` sin `await`, límites (0, negativos, listas largas).
2. **Reglas del dominio** (`CLAUDE.md`):
   - las coordenadas van de 0 a 1 sobre la imagen original;
   - una hoja sin escala no se mide, nunca se asume 1;
   - las cantidades las calcula el backend; el frontend no las recalcula ni las inventa;
   - un gesto de la persona es una sola llamada a `shapes:batch`.
3. **Fallos:** qué ve la persona si la API falla, tarda o responde vacío. Cada pantalla tiene su estado de carga, de error y vacío.
4. **Datos en caché:** después de escribir, se invalidan las consultas que cambian (`queryKeys` en `frontend/src/api/queries.ts`).
5. **Fronteras entre iniciativas:** cada una toca su carpeta. Un cambio en `frontend/src/api/` o en una pantalla ajena se avisa antes.
6. **Seguridad:** nada de `dangerouslySetInnerHTML` con texto de la API o del asistente; ningún secreto en el cliente.
7. **Pruebas:** la lógica nueva tiene prueba, y esa prueba fallaría si se rompe lo que protege.
8. **Convenciones**, al final: textos en español y de tú, código y commits en inglés, estilos con los tokens de `frontend/src/styles/tokens.css`.

## Salida

Una lista corta: severidad · confianza · `archivo:línea` · qué pasa · escenario concreto · arreglo mínimo. Cierra con qué revisaste y qué no.
