# Estado del proyecto

Nota de traspaso entre sesiones. Se actualiza al cerrar cada bloque de trabajo.

**Última actualización:** 2026-12-24

## Hecho

- Esqueleto del monorepo: web (Next.js, PWA, castellano y catalán), API (NestJS, Prisma, PostgreSQL con pgvector), generador local y paquetes `schemas` y `ai`.
- Tests unitarios, de integración y E2E, y CI en GitHub Actions con auditoría de dependencias y Dependabot.
- Reglas de trabajo en [CLAUDE.md](../CLAUDE.md).
- Specs aprobadas, sin implementar: [F-01](../specs/F-01.md) (cuenta con Google y roles), [F-18](../specs/F-18.md) (panel del SuperAdmin), [precarga del catálogo](../specs/precarga-catalogo.md) y [RAG](../specs/rag.md).

Todavía no hay ninguna funcionalidad.

## Siguiente

1. Aprobar la spec de los [proveedores de IA](../specs/proveedores-ia.md), en borrador, y escribir la de los lotes con IA local (F-22).
2. Implementar F-01, con los textos de Privacidad y Condiciones, y después F-18.
3. Instalar Ollama y escribir su guía.

## Por decidir

- Nombre de la app, fuentes y licencia.
