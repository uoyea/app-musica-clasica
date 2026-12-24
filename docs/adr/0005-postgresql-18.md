# 0005: PostgreSQL 18

**Estado:** Aceptado · **Fecha:** 2026-12-24

## Contexto

La especificación pedía PostgreSQL 16, con soporte hasta noviembre de 2028. Todavía no hay datos que migrar.

## Decisión

PostgreSQL 18, con la imagen `pgvector/pgvector:pg18`. Tiene soporte hasta noviembre de 2030 y genera UUID v7 con su función `uuidv7()`. La 19 se descarta por reciente.

## Consecuencias

- El volumen se monta en `/var/lib/postgresql` y se llama `postgres18-data`. El anterior, `postgres-data`, no se borra ni se usa.
- Los tests de integración usan la misma imagen que `docker-compose.yml`.
