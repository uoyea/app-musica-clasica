# App de música clásica

Web de escucha activa de música clásica, en castellano y catalán. Trabajo Fin de Máster. El nombre de la app está por decidir: usa nombres neutros en el código. El provisional solo está en `apps/web/src/config/marca.ts`, en los logos de `apps/web/public` y en los tests E2E.

Estado: esqueleto del proyecto, sin funcionalidades. La estructura y la puesta en marcha están en `README.md`.

## Cómo trabajar

- Responde en castellano y actúa como developer senior: justifica las decisiones.
- No inventes nada. Ante cualquier duda, pregunta antes de seguir, de una en una.
- La especificación general no está en el repo. Si falta un dato en `specs/`, pregunta.
- Primero la spec y los tests, después el código:
  1. `specs/F-xx.md` a partir de `specs/plantilla.md`, con criterios Dado / Cuando / Entonces. No se escribe código hasta que el autor la aprueba.
  2. Esquemas Zod de entrada y salida, incluidas las respuestas del LLM.
  3. Tests que fallan: unitarios, de integración con PostgreSQL real y E2E en los flujos principales.
  4. Implementar hasta que pasen y refactorizar.
- Nada está terminado sin tests y con todas las comprobaciones en verde.

## Comandos

- `pnpm preparar`: compila `packages/*` y genera el cliente de Prisma. Hace falta tras instalar, al cambiar un paquete y al cambiar el esquema de Prisma.
- `pnpm db:arriba`, `pnpm db:migrar` y `pnpm dev`: arrancan el entorno (con Docker abierto).
- Antes de cada commit: `pnpm lint`, `pnpm tipos`, `pnpm test`, `pnpm test:integracion` (con Docker) y `pnpm test:e2e`.
- `pnpm formato`: corrige el formato.

## Convenciones

- Nombres del dominio, textos y commits en castellano.
- API y paquetes son ESM: los imports relativos llevan `.js`.
- Los esquemas que comparten varias apps van en `packages/esquemas`.
- Todo texto de la interfaz va en `apps/web/messages/es.json` y `ca.json`, nunca escrito en el componente.
- La interfaz se diseña primero para móvil y debe seguir siendo instalable como PWA.
- Colores: usa los de `apps/web/src/app/globals.css`. Las fuentes están por decidir.
- Prisma no modela los vectores: esas consultas van en SQL con `$queryRaw`.

## Reglas de la IA de la app

- Toda llamada a un LLM pasa por `LlmProvider` (`packages/ia`) y su respuesta se valida con Zod.
- Los tests usan `LlmFalso`, nunca un LLM real.
- La app no muestra ningún dato generado que no tenga una fuente que lo respalde, y distingue siempre lo verificado de lo generado.

## Seguridad

- El repo es público. Nunca subas claves, contraseñas ni datos personales: van en `.env`, y `.env.example` lista las variables sin valores.
- Los commits usan el email privado de GitHub ya configurado en este repo. No lo cambies.
- Pide permiso antes de subir a GitHub, forzar una subida o borrar datos.

## Versiones fijadas

TypeScript 6, ESLint 9 y Prisma 7 a propósito: al montar el proyecto, otras herramientas no admitían TypeScript 7 ni ESLint 10, y Prisma 8 era preliminar. No las subas sin comprobarlo.
