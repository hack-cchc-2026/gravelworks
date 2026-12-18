---
name: relevo
description: Deja una tarea en un estado que otra sesión, o la misma después de compactar el contexto, retoma en minutos. Úsala antes de compactar, al cerrar con la tarea a medias, o cuando pidan «deja el relevo» o «deja anotado dónde quedaste».
---

# Relevo

## Pasos

1. **Termina el paso en curso.** No dejes un archivo a medio editar ni pruebas en rojo sin anotar.
2. **Commit y push en tu rama**, con los archivos de la tarea agregados por nombre. Si no pasa el qa, el mensaje empieza con `wip:`.
3. **Anota el relevo** en la ficha de la iniciativa (`backlog/iniciativas/FE-NN.md`, sección «Relevo»), en no más de 8 líneas:

```
Hecho: lo terminado, con archivos y pruebas que pasan.
Falta: lo que queda, en pasos concretos.
Siguiente: el primer paso exacto (archivo y qué cambiar).
Rama: feat/fe-NN-nombre @ <commit corto>.
Trampas: lo que costó y no hay que repetir.
```

4. **Avisa** a quien coordina la pista que el relevo quedó escrito.

## Al retomar

1. Lee la sección «Relevo» de la ficha y `git log -3` de la rama.
2. Empieza por «Siguiente». No releas lo que dice «Hecho».
3. Antes de editar, corre solo las pruebas de lo que vas a tocar.
