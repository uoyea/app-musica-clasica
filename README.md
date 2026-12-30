# App de música clásica

Web de escucha activa de música clásica, en castellano y catalán. El nombre definitivo está por decidir.

> Estado: en desarrollo. Ya se puede crear una cuenta con Google (F-01).

## Estructura

| Carpeta                | Contenido                                                      |
| ---------------------- | -------------------------------------------------------------- |
| `apps/web`             | Next.js, mobile first e instalable como PWA                    |
| `apps/api`             | NestJS + Prisma                                                |
| `apps/local-generator` | Generación de fichas por lotes con Ollama (F-22)               |
| `packages/schemas`     | Esquemas Zod compartidos                                       |
| `packages/ai`          | Contrato `LlmProvider`, Groq, Cloudflare, reparto y cuota      |
| `specs`                | Una especificación por funcionalidad, escrita antes del código |
| `docs`                 | Estado del proyecto, decisiones y guías                        |

## Puesta en marcha

Hace falta Node 26, pnpm 12 y Docker.

1. `pnpm install`
2. Copia `.env.example` como `.env` y rellena los valores: la contraseña va en `POSTGRES_PASSWORD` y en `DATABASE_URL`, las claves de Google se crean con [esta guía](docs/guias/google-oauth.md) y `EXTERNAL_API_CONTACT` es la dirección del repositorio.
3. `pnpm db:up` arranca PostgreSQL con pgvector.
4. `pnpm run setup` compila los paquetes compartidos y genera el cliente de Prisma.
5. `pnpm db:migrate` aplica las migraciones.
6. `pnpm catalog:import` carga el catálogo de compositores y obras desde la copia del repositorio, sin internet.
7. `pnpm models:fetch` descarga el modelo de embeddings (unos 450 MB) en `models/` y comprueba su huella. Sin él, la API arranca, pero sin fuentes para la IA.
8. `pnpm catalog:embed` calcula el embedding de cada obra. Tarda unos minutos la primera vez; después, solo recalcula lo que cambia.
9. `pnpm dev`

Las claves de IA son opcionales: sin ellas, la app funciona con la IA desactivada. Cómo crearlas y comprobarlas con `pnpm ai:check`: [esta guía](docs/guias/proveedores-ia.md).

La web queda en <http://localhost:3000>, la API en <http://localhost:3001/health> y su documentación en <http://localhost:3001/docs>.

### Catálogo

Los datos del catálogo están en [data/catalog](data/catalog), y sus reglas en la [spec de la precarga](specs/precarga-catalogo.md):

- `composers-wikidata.json`: la lista revisada que enlaza cada compositor de Open Opus con Wikidata. `pnpm catalog:match-composers` añade los nuevos, y los que quedan por revisar se corrigen a mano.
- `extra-composers.json`: compositores que no están en Open Opus.
- `portraits.json`: retratos aprobados, cambiados o quitados a mano.
- `copy/`: la copia que lee `catalog:import`. Se renueva con `pnpm catalog:refresh`, que necesita `EXTERNAL_API_CONTACT` en `.env` y tarda unos minutos.

## Comprobaciones

| Comando                 | Qué hace                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`             | ESLint                                                                                                            |
| `pnpm format:check`     | Formato                                                                                                           |
| `pnpm typecheck`        | TypeScript                                                                                                        |
| `pnpm test`             | Tests unitarios                                                                                                   |
| `pnpm test:integration` | API contra un PostgreSQL real (necesita Docker)                                                                   |
| `pnpm test:cov`         | Unitarios e integración de la API con cobertura                                                                   |
| `pnpm test:embeddings`  | El modelo de embeddings real (necesita `pnpm models:fetch`). No está en la CI                                     |
| `pnpm audit`            | Vulnerabilidades de las dependencias                                                                              |
| `pnpm test:e2e`         | Web y API en Android, iPhone y escritorio (necesita Docker). La primera vez: `pnpm --filter web test:e2e:install` |

## Secretos

Las claves van en `.env`, que está excluido de git. `.env.example` lista las variables sin valores.

## Licencia

Pendiente de decidir. Mientras tanto, todos los derechos reservados.
