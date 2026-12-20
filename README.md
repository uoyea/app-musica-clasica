# App de música clásica

Web de escucha activa de música clásica, en castellano y catalán. Trabajo Fin de Máster. El nombre definitivo está por decidir.

> Estado: esqueleto del proyecto. Todavía no hay funcionalidades.

## Estructura

| Carpeta                | Contenido                                                      |
| ---------------------- | -------------------------------------------------------------- |
| `apps/web`             | Next.js, mobile first e instalable como PWA                    |
| `apps/api`             | NestJS + Prisma                                                |
| `apps/generador-local` | Generación de fichas por lotes con Ollama (F-22)               |
| `packages/esquemas`    | Esquemas Zod compartidos                                       |
| `packages/ia`          | Contrato `LlmProvider` y proveedor falso para los tests        |
| `specs`                | Una especificación por funcionalidad, escrita antes del código |
| `docs`                 | Guías y documentación                                          |

## Puesta en marcha

Hace falta Node 26, pnpm 12 y Docker.

1. `pnpm install`
2. Copia `.env.example` como `.env` y pon una contraseña en `POSTGRES_PASSWORD` y en `DATABASE_URL`.
3. `pnpm db:arriba` arranca PostgreSQL con pgvector.
4. `pnpm preparar` compila los paquetes compartidos y genera el cliente de Prisma.
5. `pnpm db:migrar` aplica las migraciones.
6. `pnpm dev`

La web queda en <http://localhost:3000>, la API en <http://localhost:3001/salud> y su documentación en <http://localhost:3001/docs>.

## Comprobaciones

| Comando                 | Qué hace                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm lint`             | ESLint y formato                                                                                |
| `pnpm tipos`            | TypeScript                                                                                      |
| `pnpm test`             | Tests unitarios                                                                                 |
| `pnpm test:integracion` | API contra un PostgreSQL real (necesita Docker)                                                 |
| `pnpm test:e2e`         | Web en móvil y escritorio. La primera vez: `pnpm --filter web exec playwright install chromium` |

## Secretos

Las claves van en `.env`, que está excluido de git. `.env.example` lista las variables sin valores.

## Licencia

Pendiente de decidir. Mientras tanto, todos los derechos reservados.
