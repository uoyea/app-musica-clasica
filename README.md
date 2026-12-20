# App de música clásica

Web de escucha activa de música clásica, en castellano y catalán. Trabajo Fin de Máster. El nombre definitivo está por decidir.

> Estado: esqueleto del proyecto. Todavía no hay funcionalidades.

## Estructura

| Carpeta                | Contenido                                                      |
| ---------------------- | -------------------------------------------------------------- |
| `apps/web`             | Next.js, mobile first e instalable como PWA                    |
| `apps/api`             | NestJS + Prisma                                                |
| `apps/local-generator` | Generación de fichas por lotes con Ollama (F-22)               |
| `packages/schemas`     | Esquemas Zod compartidos                                       |
| `packages/ai`          | Contrato `LlmProvider` y proveedor falso para los tests        |
| `specs`                | Una especificación por funcionalidad, escrita antes del código |
| `docs`                 | Estado del proyecto, decisiones y guías                        |

## Puesta en marcha

Hace falta Node 26, pnpm 12 y Docker.

1. `pnpm install`
2. Copia `.env.example` como `.env` y pon una contraseña en `POSTGRES_PASSWORD` y en `DATABASE_URL`.
3. `pnpm db:up` arranca PostgreSQL con pgvector.
4. `pnpm run setup` compila los paquetes compartidos y genera el cliente de Prisma.
5. `pnpm db:migrate` aplica las migraciones.
6. `pnpm dev`

La web queda en <http://localhost:3000>, la API en <http://localhost:3001/health> y su documentación en <http://localhost:3001/docs>.

## Comprobaciones

| Comando                 | Qué hace                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm lint`             | ESLint                                                                                    |
| `pnpm format:check`     | Formato                                                                                   |
| `pnpm typecheck`        | TypeScript                                                                                |
| `pnpm test`             | Tests unitarios                                                                           |
| `pnpm test:integration` | API contra un PostgreSQL real (necesita Docker)                                           |
| `pnpm test:cov`         | Unitarios e integración de la API con cobertura                                           |
| `pnpm audit`            | Vulnerabilidades de las dependencias                                                      |
| `pnpm test:e2e`         | Web en Android, iPhone y escritorio. La primera vez: `pnpm --filter web test:e2e:install` |

## Secretos

Las claves van en `.env`, que está excluido de git. `.env.example` lista las variables sin valores.

## Licencia

Pendiente de decidir. Mientras tanto, todos los derechos reservados.
