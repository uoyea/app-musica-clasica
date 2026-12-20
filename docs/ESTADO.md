# Estado del proyecto

Nota de traspaso entre sesiones. Se actualiza al cerrar cada bloque de trabajo.

**Última actualización:** 2026-12-20

## Hecho

- Esqueleto del monorepo: web (Next.js, PWA, castellano y catalán), API (NestJS, Prisma, PostgreSQL con pgvector), generador local y paquetes `schemas` y `ai`.
- Tests unitarios, de integración y E2E, y CI en GitHub Actions con auditoría de dependencias y Dependabot.
- Reglas de trabajo en [CLAUDE.md](../CLAUDE.md).

Todavía no hay ninguna funcionalidad.

## Siguiente

1. Spec de F-01 (cuenta con Google y roles), en `specs/F-01.md`.
2. Resto de specs de la semana 1: lotes con IA local (F-22), precarga del catálogo, RAG y proveedores de IA.
3. Instalar Ollama y escribir su guía.

## Por decidir

- Nombre de la app, fuentes y licencia.
- Con la spec de F-01: cómo validar en NestJS. `nestjs-zod` 5.6 solo admite NestJS 10 y 11, y aquí se usa el 12.
- PostgreSQL 16 (el de la especificación) o 18.
