# CLAUDE.md — GravelWorks

App para cubicar planos de construcción: subir un plano, fijar la escala, medir líneas, áreas y conteos por partida, y obtener las cantidades; además, un asistente con IA que mide solo. Equipo GravelWorks, Hack 2026 CChC (18 al 20 de diciembre de 2026).

Tablero: `backlog/TABLERO.md`. Historias de usuario: issues de GitHub.

## Arquitectura

```
Navegador (cuenta de Google del equipo, por IAP)
    │
    ├──> Cloud Run: un contenedor con FastAPI y el build del frontend (mismo origen, sin CORS)
    │        ├─> Cloud SQL (PostgreSQL)
    │        ├─> Cloud Storage (PDF y páginas)
    │        └─> Claude API (asistente)
    └──> subida del PDF directo a Cloud Storage (URL firmada)
```

- `frontend/`: Vite, React, TypeScript, react-konva, TanStack Query, Zustand y react-router. Llama a la API con rutas relativas `/api/...`. No tiene ingreso propio: el acceso lo controla IAP.
- `backend/`: FastAPI (otra pista). En producción sirve también `frontend/dist`.

## Cómo trabajamos

Las personas definen y revisan; los agentes toman una iniciativa lista, la ejecutan contra su validación y la dejan **Por revisar**. Un agente nunca la marca hecha.

1. **No hagas cambios que no te pidieron.** Lo adyacente se anota como iniciativa nueva en `backlog/`; no se toca.
2. **Si el pedido es ambiguo**, elige la opción más razonable y dilo en el informe. Si de verdad no puedes elegir, pregunta una vez, con opciones concretas, y detente.
3. **El contrato manda.** La API se consume como dice el contrato de la referencia. Si hay que cambiarlo, se propone y se avisa a las otras pistas antes de fusionar.
4. **Verifica antes de decir «listo»** con `scripts/qa.sh completo`, y di qué no pudiste ver en pantalla.
5. **Credenciales y configuración:** solo por variables de entorno (`.env.local`, ignorado). Nunca en el repo, en un informe ni en un log.
6. **Dependencias:** un paquete nuevo se anota en el informe con su motivo. `frontend/package.json` y su lockfile los toca una sola rama a la vez.
7. **Idioma:** la interfaz va en español y en sistema métrico primero (m, m², m³), con pies como alternativa. El código, los nombres de rama, los mensajes de commit y los títulos de PR van en inglés. La documentación del proceso (`backlog/`, este archivo) va en español.

## Git

- `main`: solo recibe un PR `dev → main` por tanda. Nadie trabaja directo en `main`.
- `dev`: rama de integración.
- **Una rama por feature, sacada de `dev`:** `feat/fe-04-viewer`. Commits chicos y seguidos, con push. Se fusiona a `dev` cada vez que pasa el qa, varias veces por iniciativa.
- **Mensajes de commit en inglés**, con la clave de la iniciativa: `feat(viewer): pointer-anchored zoom (FE-04)`. Prefijos: `feat`, `fix`, `test`, `docs`, `chore`, `refactor`.
- Commits solo con los archivos de la tarea, agregados por nombre. Nada de `git add -A`, `git add .` ni `git commit -a`. Nunca `--force` ni `--no-verify`.

## Varias sesiones a la vez

- **Una rama, un escritor.** Cada sesión que escribe código trabaja en su propio worktree y en su rama: `git worktree add ../gw-fe-04 -b feat/fe-04-viewer origin/dev`.
- Antes de empezar y antes de cada commit: `git status` y `git log -5`. Si aparece un cambio que no es tuyo, detente, no lo reviertas y repórtalo.
- Antes de fusionar a `dev`: `git fetch` y `git merge origin/dev` en tu rama, con el qa en verde después del merge.
- Al cerrar una sesión, el estado queda en el repo (tablero y «Registro» de la iniciativa), no en la memoria del agente.

## Backlog

- `backlog/TABLERO.md`: las historias y las iniciativas, con su estado.
- `backlog/iniciativas/FE-NN.md`: objetivo, criterios de aceptación, qué no incluye, qué leer, validación y archivos.
- **Tomar:** cambia la fila a «En curso — <persona o sesión>» con un commit chico en `dev` (`docs(board): take FE-04`), y escribe en la iniciativa un plan de 10 líneas como mucho antes de la primera edición.
- **Entregar:** deja la iniciativa «Por revisar» con el commit de `dev`, los criterios marcados y, en «Registro», qué se hizo, qué falta y qué no se pudo ver en pantalla.
- **Trabado:** estado «Bloqueada» con la pregunta concreta, y te detienes. No adivines.
- **Un solo tablero para los dos repos.** El plan vive en el `backlog/` de maramir6/gravelworks-takeoff (`backlog/TABLERO.md`, iniciativas `INI-NNN`). Todo trabajo nuevo en este repo cita una INI de ese tablero en la rama y en el commit (`feat(cartera): server-side store (INI-165)`); si no existe, se crea allá primero. Las FE y CUB de este `backlog/` que ya están abiertas se terminan aquí, pero no se crean nuevas.
- Un módulo nuevo de `frontend/src/` o de `integrations/` se anota en `docs/inventario-frontend.md` del repo del backend. Ningún dato del negocio se guarda solo en el navegador (`localStorage`): va al servidor (F-16 de ese tablero).

## Referencia

Los contratos de la API, las specs de comportamiento y las maquetas están en el repo privado del equipo `gravelworks-takeoff`, clonado al lado de este: `../gravelworks-takeoff`.

- **Commit fijado: `2558641`.** Se lee siempre con `git -C ../gravelworks-takeoff show 2558641:<ruta>`, para que todas las sesiones usen el mismo contrato aunque ese repo avance. Si el contrato cambia, se sube el commit aquí y se avisa.
- Se lee, no se copia: de ese repo no pasa a este ni documentación ni código. La maqueta manda en la disposición; la spec manda en el comportamiento y el alcance.
- Rutas útiles: `docs/contratos/01_datos_y_api.md`, `docs/contratos/02_cantidades.md`, `specs/00N-*/spec.md`, `docs/maquetas/`.

## Convenciones que no se discuten

- Coordenadas normalizadas de 0 a 1 sobre la imagen, origen arriba a la izquierda.
- La escala se guarda como pulgadas de papel por pie real; una escala métrica 1:N es `12/N`. `null` es «sin escala», nunca 1.
- Las dimensiones de una partida se guardan en pulgadas.
- Las cantidades solo las calcula el backend. El frontend las muestra; sin escala se ve «—», nunca un número.
- En la API el recurso se llama `condition`; en la interfaz, «partida».

## Verificar

- `scripts/qa.sh rapido`: tipos y pruebas del frontend.
- `scripts/qa.sh completo`: además lint y build.
- Por etapas (así lo usa el CI): `scripts/qa.sh estatica` (typecheck y lint), `scripts/qa.sh build`, y `scripts/qa.sh pruebas --shard=N/3` (pruebas en 3 shards paralelos).
- Contrato contra un backend en marcha (escribe un proyecto de prueba ahí; úsalo en local o en un ambiente de pruebas): `VITE_LIVE_API=http://127.0.0.1:8000 npx vitest run src/api/live.test.ts`, desde `frontend/`.

## Skills y agentes del repo

En `.claude/`, para cualquier sesión de Claude Code que se abra aquí:

- `revision-senior` (skill): revisión del diff propio antes de avisar que una rama está lista.
- `relevo` (skill): deja anotado dónde quedó una tarea antes de compactar o de cerrar.
- `revisor-independiente` (agente): mira una rama terminada sin contexto y responde «sale» o «corregir», antes de fusionarla a `dev`.
- `escritor-pruebas` (agente): escribe pruebas para lógica que quedó sin cubrir, sin tocar el código.
- Sin backend: `npm run dev:mock` en `frontend/` levanta la app contra la simulación en memoria.
- Con planos locales (fuera del repo, nunca se suben): `npm run dev:mock:local` suma a la simulación los proyectos de un paquete. La carpeta va en `GW_LOCAL_PACK` (PowerShell: `$env:GW_LOCAL_PACK="<carpeta>"; npm run dev:mock:local`; bash: `GW_LOCAL_PACK="<carpeta>" npm run dev:mock:local`) o en una línea `GW_LOCAL_PACK=<carpeta>` de `frontend/.env.local`, que git ignora. Solo existe en el servidor de desarrollo: `vite build` y `vite preview` no lo sirven.

## Errores que ya se repitieron

- Ningún texto del servidor se muestra a la persona (ni `message` ni `error`): el mensaje se elige por `code` (`errorMessage` en `frontend/src/api/errors.ts`) y el crudo va a la consola.
