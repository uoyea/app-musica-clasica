# 0002: Versiones fijadas

**Estado:** Aceptado · **Fecha:** 2026-12-20

## Contexto

Algunas herramientas tienen una versión mayor que el resto del proyecto aún no admite.

## Decisión

| Pieza      | Versión | Por qué no la última                                                                                         |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| TypeScript | 6.0     | `typescript-eslint` 8.76 no admite la 6.1 ni la 7                                                            |
| ESLint     | 9       | `eslint-plugin-react`, que usa la configuración de Next.js, no admite la 10. npm ya marca la 9 como obsoleta |
| Prisma     | 7.10    | La 8 es una versión preliminar, aunque npm la ofrezca como `latest`                                          |

**Correcciones de seguridad:** Prisma 7.10.1 fija dos dependencias con vulnerabilidades altas. Se fuerza la versión corregida en `pnpm-workspace.yaml`:

- `effect` `^3.22.4`, en `@prisma/config` (GHSA-7589-6fvf-x4pw).
- `mysql2` `^3.25.0`, en `prisma` (GHSA-f763-mv98-7rv9). La app usa PostgreSQL y no se conecta a MySQL, así que el fallo no le afecta.

## Consecuencias

- Dependabot no propone estas subidas. Se revisan a mano, cada una en su commit.
- Cada corrección se quita cuando Prisma la incluya.
