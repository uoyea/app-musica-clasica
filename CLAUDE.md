# App de música clásica

Web de escucha activa de música clásica, en castellano y catalán. El nombre de la app está por decidir: usa nombres neutros en el código. El provisional solo está en `apps/web/src/config/brand.ts`, en los logos de `apps/web/public` y en los tests E2E.

**Al empezar una sesión, lee [docs/ESTADO.md](docs/ESTADO.md)**: dice qué está hecho y qué toca. Actualízalo al cerrar cada bloque de trabajo. La estructura y la puesta en marcha están en [README.md](README.md).

## Cómo trabajar

- Responde en castellano y actúa como developer senior: la seguridad va por delante y cada decisión se justifica.
- No inventes nada. Si algo no está definido, es ambiguo o choca con la realidad (una librería que no existe, versiones incompatibles), pregunta antes de decidir, de una en una. No lo resuelvas por tu cuenta para contarlo después.
- La especificación general no está en el repo. Si falta un dato en `specs/`, pregunta.
- Si una tarea contradice una spec, un ADR o este archivo, avisa antes de implementarla.
- Primero la spec y los tests, después el código:
  1. `specs/F-xx.md` a partir de `specs/plantilla.md`, con criterios Dado / Cuando / Entonces. No se escribe código hasta que el autor la aprueba.
  2. Esquemas Zod de entrada y salida, incluidas las respuestas del LLM.
  3. Tests que fallan.
  4. Implementar hasta que pasen y refactorizar.
- Las decisiones técnicas se anotan en [docs/adr/](docs/adr/README.md), breves.

## Comandos

- `pnpm run setup`: compila `packages/*` y genera el cliente de Prisma. Hace falta tras instalar, al cambiar un paquete y al cambiar el esquema de Prisma. Lleva `run` porque `pnpm setup` es otra cosa.
- `pnpm db:up`, `pnpm db:migrate` y `pnpm dev`: arrancan el entorno (con Docker abierto).
- Antes de cada commit: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm test:cov` (con Docker) y `pnpm test:e2e`.
- `pnpm format`: corrige el formato.

## Convenciones

- **Código en inglés:** archivos, variables, tablas, campos, rutas de la API, códigos de error y claves de traducción. En castellano van la interfaz (con su traducción), las specs, la documentación, los comentarios, las descripciones de los tests y los commits (ADR 0001).
- Las URL públicas de la web sí van en el idioma del usuario, por ejemplo `/es/obra/...`.
- TypeScript estricto. API y paquetes son ESM: los imports relativos llevan `.js`.
- La API se organiza en módulos de Nest por dominio.
- Los esquemas que comparten varias apps van en `packages/schemas`.
- Ningún texto literal en la interfaz: va en `apps/web/messages/es.json` y `ca.json`, siempre en los dos a la vez. Fechas y números con `Intl`.
- La interfaz se diseña primero para móvil y debe seguir siendo instalable como PWA.
- Colores: usa los de `apps/web/src/app/globals.css`. Las fuentes están por decidir.
- Prisma no modela los vectores: esas consultas van en SQL con `$queryRaw`, siempre con parámetros.

## Seguridad

El repo es público:

- Nunca subas claves, contraseñas ni datos personales: van en `.env`, y `.env.example` lista las variables sin valores.
- Los commits usan el email privado de GitHub ya configurado en este repo. No lo cambies.
- Pide permiso antes de subir a GitHub, forzar una subida o borrar datos.

En la API, desde la primera funcionalidad (F-01):

- La sesión se exige **por defecto** en todos los endpoints. Hacer uno público es una decisión de seguridad y se justifica en un comentario.
- Los roles se comprueban siempre en el servidor.
- Los datos de un oyente (diario, previas, estadísticas) se filtran por el usuario de la sesión, **nunca** por un id que llegue en la petición.
- Cada endpoint lleva tests de permisos: sin sesión, con un rol insuficiente y con la sesión de otro usuario.
- Los tokens (refresh, token del generador local) se guardan solo como hash.

## Validación y errores

- Toda entrada se valida en el servidor con Zod: se rechazan los campos desconocidos y hay límites de longitud, cantidad y tamaño y tipo real de archivo. La web valida solo para ayudar al usuario.
- Las variables de entorno se validan al arrancar.
- La API responde los errores con un `code` estable en mayúsculas (`WORK_NOT_FOUND`) y la web lo traduce. La API no devuelve textos para el usuario.

## Logs

- En la API, el logger de Nest, nunca `console.log`.
- Nunca se registran tokens, cookies, cabeceras de autorización ni datos personales.

## IA de la app

- Toda llamada a un LLM pasa por `LlmProvider` (`packages/ai`) y su respuesta se valida con Zod.
- La app no muestra ningún dato generado que no tenga una fuente que lo respalde, y distingue siempre lo verificado de lo generado.

## Tests

- Nada está terminado sin tests y con todas las comprobaciones en verde.
- Unitarios para la lógica, de integración con PostgreSQL real para cada endpoint (éxito, validación y permisos) y E2E para los flujos principales, en Android, iPhone y escritorio.
- Cobertura mínima del 80 % en los servicios de la API (`*.service.ts`).
- Los tests usan `FakeLlmProvider`, nunca un LLM real.

## Dependencias

- TypeScript 6, ESLint 9 y Prisma 7 están fijados a propósito (ADR 0002). No los subas sin comprobarlo.
- Nunca añadas excepciones a la antigüedad mínima de las versiones (`minimumReleaseAge` de pnpm).
- Antes de añadir una librería, pregunta.

## Commits y pull requests

Pequeños, en castellano y con prefijo: `feat(web): …`, `fix(api): …`, `test(api): …`, `docs: …`, `refactor: …`, `chore(deps): …`.

El título y la descripción de las pull requests van también en castellano. Cada afirmación se comprueba antes en el código o en la spec: nada inventado ni supuesto. Se dice qué se ha probado de verdad y qué queda pendiente.
